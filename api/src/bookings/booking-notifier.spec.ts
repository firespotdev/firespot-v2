import { Types } from "mongoose";
import { BookingNotifier } from "./booking-notifier";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(smsFails = false) {
  const firebaseService = {
    sendPushNotification: jest.fn(() => Promise.resolve()),
  };
  const smsService = {
    sendSms: jest.fn(() =>
      smsFails ? Promise.reject(new Error("down")) : Promise.resolve({}),
    ),
  };
  const userModel = {
    findById: () => ({
      select: () => ({ lean: () => exec({ fcmTokens: ["t1"] }) }),
    }),
  };
  const notifier = new BookingNotifier(
    { server: null } as any,
    firebaseService as any,
    userModel as any,
    smsService as any,
  );
  return { notifier, firebaseService, smsService };
}

const booking: any = {
  _id: new Types.ObjectId(),
  customerUserId: new Types.ObjectId(),
  customerPhone: "+2348000000101",
};

describe("BookingNotifier.remindCustomer", () => {
  it("sends the customer a push and an SMS with the same words", async () => {
    const { notifier, firebaseService, smsService } = setup();

    await notifier.remindCustomer(
      booking,
      ["Braids and pedicure tomorrow at 10 AM", "Your PIN is 7314"],
      { type: "booking.reminder" },
    );

    expect(firebaseService.sendPushNotification).toHaveBeenCalledWith(
      ["t1"],
      "Braids and pedicure tomorrow at 10 AM",
      "Your PIN is 7314",
      { type: "booking.reminder", bookingId: String(booking._id) },
    );
    expect(smsService.sendSms).toHaveBeenCalledWith(
      "+2348000000101",
      "Firespot: Braids and pedicure tomorrow at 10 AM. Your PIN is 7314",
    );
  });

  it("adds the link to the SMS when there is one", async () => {
    const { notifier, smsService } = setup();

    await notifier.remindCustomer(
      booking,
      ["How was it?", "Rate your experience"],
      {
        type: "booking.feedback",
        link: "https://lite.firespot.co/x",
      },
    );

    expect(smsService.sendSms).toHaveBeenCalledWith(
      "+2348000000101",
      "Firespot: How was it? Rate your experience https://lite.firespot.co/x",
    );
  });

  it("still pushes when the SMS fails", async () => {
    const { notifier, firebaseService } = setup(true);

    await expect(
      notifier.remindCustomer(booking, ["A", "B"], {
        type: "booking.reminder",
      }),
    ).resolves.toBeUndefined();
    expect(firebaseService.sendPushNotification).toHaveBeenCalled();
  });
});
