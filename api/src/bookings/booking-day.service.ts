import { timingSafeEqual } from "crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { checkPin } from "../orders/order-pin";
import {
  Booking,
  type BookingDocument,
  type BookingState,
  type CheckInMethod,
} from "../schemas/booking.schema";

/** The shop can mark a no-show once the customer is this late. */
export const NO_SHOW_AFTER_MS = 30 * 60_000;
/** What +30 min adds to a visit that runs over. */
export const EXTEND_MINUTES = 30;

/** The customer's QR or PIN; "no_pin" when the shop checks them in anyway. */
export type CheckInProof = { token?: string; pin?: string } | "no_pin";

export interface CheckInOptions {
  /** Who attends, for a booking nobody was assigned to. */
  attendee?: { key: string; name: string };
}

const sameSecret = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * The day of the booking at the shop: checking the customer in, running
 * over, and a customer who didn't come.
 */
@Injectable()
export class BookingDayService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
  ) {}

  async checkIn(
    id: Types.ObjectId,
    proof: CheckInProof,
    options: CheckInOptions = {},
    now = new Date(),
  ): Promise<BookingDocument> {
    const booking = await this.withSecrets(id);
    this.expect(
      booking,
      "confirmed",
      "Only a confirmed booking can be checked in",
    );
    const method = await this.prove(booking, proof, now);
    const attendee = !booking.staffKey ? options.attendee : undefined;
    return this.move(booking, "confirmed", {
      $set: {
        status: "in_progress",
        checkedInAt: now,
        checkInMethod: method,
        wrongPinTries: 0,
        pinLockedUntil: null,
        ...(attendee
          ? { staffKey: attendee.key, staffName: attendee.name }
          : {}),
      },
    });
  }

  async extend(id: Types.ObjectId): Promise<BookingDocument> {
    const booking = await this.withSecrets(id);
    this.expect(
      booking,
      "in_progress",
      "Only a booking that has started can run over",
    );
    const by = EXTEND_MINUTES * 60_000;
    return this.move(booking, "in_progress", {
      $set: {
        endsAt: new Date(booking.endsAt.getTime() + by),
        blockEndsAt: new Date(booking.blockEndsAt.getTime() + by),
      },
      $inc: { extendedMinutes: EXTEND_MINUTES },
    });
  }

  async markNoShow(
    id: Types.ObjectId,
    now = new Date(),
  ): Promise<BookingDocument> {
    const booking = await this.withSecrets(id);
    this.expect(
      booking,
      "confirmed",
      "Only a confirmed booking can be a no-show",
    );
    if (now.getTime() < booking.startsAt.getTime() + NO_SHOW_AFTER_MS) {
      throw new ConflictException(
        "You can mark a no-show 30 minutes after the start time",
      );
    }
    return this.move(booking, "confirmed", {
      $set: { status: "no_show", noShowAt: now },
    });
  }

  // ---- helpers --------------------------------------------------------

  private async withSecrets(id: Types.ObjectId): Promise<BookingDocument> {
    const booking = await this.bookingModel
      .findById(id)
      .select("+pin +checkInToken")
      .exec();
    if (!booking) throw new NotFoundException("Booking not found");
    return booking;
  }

  private expect(
    booking: BookingDocument,
    status: BookingState,
    message: string,
  ) {
    if (booking.status !== status) throw new ConflictException(message);
  }

  /** Checks the QR or PIN; a wrong PIN is counted before it is refused. */
  private async prove(
    booking: BookingDocument,
    proof: CheckInProof,
    now: Date,
  ): Promise<CheckInMethod> {
    if (proof === "no_pin") return "no_pin";
    if (!proof.token === !proof.pin) {
      throw new BadRequestException("Scan the QR or enter the PIN");
    }
    if (proof.token) {
      if (
        !booking.checkInToken ||
        !sameSecret(proof.token, booking.checkInToken)
      ) {
        throw new BadRequestException(
          "This QR is for a different booking. Check the booking number with the customer.",
        );
      }
      return "qr";
    }
    const check = checkPin(booking, booking.pin ?? "", proof.pin ?? "", now);
    if (check.result === "locked") {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: "Too many wrong tries. PIN entry is locked for now.",
          lockedUntil: check.lockedUntil,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (check.result === "wrong") {
      await this.bookingModel
        .updateOne({ _id: booking._id }, { $set: check.next })
        .exec();
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Wrong PIN",
        triesLeft: check.triesLeft,
        lockedUntil: check.next.pinLockedUntil ?? undefined,
      });
    }
    return "pin";
  }

  /** Saves the change only if the booking is still where it was. */
  private async move(
    booking: BookingDocument,
    from: BookingState,
    update: Record<string, unknown>,
  ): Promise<BookingDocument> {
    const moved = await this.bookingModel
      .findOneAndUpdate({ _id: booking._id, status: from }, update, {
        returnDocument: "after",
      })
      .exec();
    if (!moved)
      throw new ConflictException(
        "This booking just changed. Refresh and try again.",
      );
    return moved;
  }
}
