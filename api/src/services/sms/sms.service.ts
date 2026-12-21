import {
  Injectable,
  InternalServerErrorException,
  BadRequestException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";

/** A slow SMS provider must not hold up the request or timer behind it. */
const SEND_TIMEOUT_MS = 10_000;

export type SmsDelivery = "delivered" | "failed" | "pending";

/** One message in Termii's history. */
interface TermiiMessage {
  message_id?: string | number;
  status?: string;
}

@Injectable()
export class SmsService {
  constructor(private configService: ConfigService) {
    // MOCK_OTP accepts any numeric code as valid — it must never run in
    // production. Fail fast at boot rather than silently authenticating anyone.
    if (this.isMockMode() && process.env.NODE_ENV === "production") {
      throw new Error(
        "MOCK_OTP must not be enabled in production. Remove MOCK_OTP or set it to false.",
      );
    }
  }

  private isMockMode(): boolean {
    return (
      this.configService.get<string>("MOCK_OTP", "false").toLowerCase() ===
      "true"
    );
  }

  /**
   * Lets notification workflows preserve their production throttles while
   * remaining repeatable in development, where an SMS is only a console log.
   */
  isMockEnabled(): boolean {
    return this.isMockMode();
  }

  /**
   * Send a generic SMS via Termii
   */
  async sendSms(to: string, message: string): Promise<any> {
    const formattedTo = this.formatPhoneNumber(to);
    const mockOtp = this.isMockMode();

    if (mockOtp) {
      console.log("🔧 MOCK MODE: SMS request:", {
        to,
        message,
      });
      return { status: "mock_success", message_id: `mock-${Date.now()}` };
    }

    const termiiApiKey = this.configService.get<string>("TERMII_API_KEY");

    if (!termiiApiKey) {
      console.error("TERMII_API_KEY is not configured");
      throw new InternalServerErrorException("SMS service is not configured.");
    }

    try {
      const payload = {
        api_key: termiiApiKey,
        to: formattedTo,
        from: "N-Alert",
        sms: message,
        type: "plain",
        channel: "dnd",
      };

      const response = await axios.post(
        "https://api.ng.termii.com/api/sms/send",
        payload,
        { timeout: SEND_TIMEOUT_MS },
      );

      console.log("SMS sent successfully via Termii:", {
        to: formattedTo,
        messageId: response.data.message_id,
      });

      return response.data;
    } catch (error) {
      this.handleTermiiError(error, "SMS");
    }
  }

  /** Whether a text reached the phone, as far as the provider knows. */
  async deliveryStatus(messageId: string): Promise<SmsDelivery> {
    if (this.isMockMode()) return "delivered";
    const { data } = await axios.get<unknown>(
      "https://api.ng.termii.com/api/sms/inbox",
      {
        params: {
          api_key: this.configService.get<string>("TERMII_API_KEY"),
          message_id: messageId,
        },
        timeout: SEND_TIMEOUT_MS,
      },
    );
    const rows = Array.isArray(data) ? (data as TermiiMessage[]) : [];
    const status = rows.find(
      (row) => String(row.message_id) === messageId,
    )?.status;
    if (!status) return "pending";
    if (/^delivered/i.test(status)) return "delivered";
    return /fail|dnd|reject|expire/i.test(status) ? "failed" : "pending";
  }

  /**
   * Send OTP via Termii
   */
  async sendOtp(
    phoneNumber: string,
    otpExpiryMinutes: number,
    otpLength: number,
    messageTemplate: string,
    pinAttempts = 3,
  ): Promise<string> {
    const formattedPhone = this.formatPhoneNumber(phoneNumber);
    const mockOtp = this.isMockMode();

    if (mockOtp) {
      const mockPinId = `mock-${Date.now()}-${Math.random().toString(36).substring(7)}`;
      console.log("🔧 MOCK MODE: OTP request:", {
        phoneNumber: formattedPhone,
        pinId: mockPinId,
        message: messageTemplate,
      });
      return mockPinId;
    }

    const termiiApiKey = this.configService.get<string>("TERMII_API_KEY");

    if (!termiiApiKey) {
      console.error("TERMII_API_KEY is not configured");
      throw new InternalServerErrorException("SMS service is not configured.");
    }

    const pinPlaceholder = `< ${"1".repeat(otpLength)} >`;
    const message = messageTemplate.replace("{{pin}}", pinPlaceholder);

    try {
      const response = await axios.post(
        "https://api.ng.termii.com/api/sms/otp/send",
        {
          api_key: termiiApiKey,
          pin_type: "NUMERIC",
          to: formattedPhone,
          from: "N-Alert", // Termii requires specific senders for OTP sometimes, keeping consistent with AuthService
          channel: "dnd",
          pin_attempts: pinAttempts,
          pin_time_to_live: otpExpiryMinutes,
          pin_length: otpLength,
          pin_placeholder: pinPlaceholder,
          message_text: message,
        },
      );

      const pinId = response.data.pinId || response.data.pin_id;

      if (!pinId) {
        console.error("Termii did not return a pin_id:", response.data);
        throw new InternalServerErrorException("Failed to generate OTP.");
      }

      console.log("OTP sent successfully via Termii:", {
        phoneNumber: formattedPhone,
        pinId,
      });

      return pinId;
    } catch (error) {
      this.handleTermiiError(error, "OTP");
    }
  }

  /**
   * Verify OTP via Termii
   */
  async verifyOtp(pinId: string, pin: string): Promise<boolean> {
    const mockOtp = this.isMockMode();

    if (mockOtp) {
      const isValid = /^\d+$/.test(pin);
      return isValid;
    }

    const termiiApiKey = this.configService.get<string>("TERMII_API_KEY");

    if (!termiiApiKey) {
      console.error("TERMII_API_KEY is not configured");
      throw new InternalServerErrorException("SMS service is not configured.");
    }

    try {
      const response = await axios.post(
        "https://api.ng.termii.com/api/sms/otp/verify",
        {
          api_key: termiiApiKey,
          pin_id: pinId,
          pin: pin,
        },
      );

      const isVerified =
        response.data.verified === "True" || response.data.verified === true;
      return isVerified;
    } catch (error) {
      if (
        axios.isAxiosError(error) &&
        (error.response?.status === 400 || error.response?.status === 422)
      ) {
        return false;
      }
      this.handleTermiiError(error, "OTP verification");
    }
  }

  /**
   * Formats a phone number for Termii (international format without +)
   * Example: 08065622894 -> 2348065622894
   * Example: +2348065622894 -> 2348065622894
   */
  private formatPhoneNumber(phone: string): string {
    // Remove all non-numeric characters
    let cleaned = phone.replace(/\D/g, "");

    // If it starts with 0 and is 11 digits, assume local Nigerian and convert
    if (cleaned.startsWith("0") && cleaned.length === 11) {
      cleaned = "234" + cleaned.substring(1);
    }

    return cleaned;
  }

  private handleTermiiError(error: any, context: string): never {
    if (axios.isAxiosError(error)) {
      console.error(`Termii ${context} error:`, {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message,
      });

      if (error.response?.status === 401) {
        throw new InternalServerErrorException(
          "SMS service authentication failed.",
        );
      }

      if (error.response?.status === 400) {
        throw new BadRequestException(
          "Invalid request format for SMS service.",
        );
      }

      throw new InternalServerErrorException(`Failed to process ${context}.`);
    }

    throw error;
  }
}
