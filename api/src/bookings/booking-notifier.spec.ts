import { Types } from "mongoose";
import { BookingNotifier } from "./booking-notifier";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(smsFails = false, withServer = false) {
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
      select: () => ({
        lean: () =>
          exec({ fcmTokens: ["t1"], profilePhotoUrl: "https://img/p.jpg" }),
      }),
    }),
  };
  const emit = jest.fn();
  const to = jest.fn(() => ({ emit }));
  const notifier = new BookingNotifier(
    { server: withServer ? { to } : null } as any,
    firebaseService as any,
    userModel as any,
    smsService as any,
  );
  return { notifier, firebaseService, smsService, to, emit };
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

describe("BookingNotifier.bookingChanged", () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it("sends the customer's news by SMS as well as push", async () => {
    const { notifier, smsService } = setup();
    await notifier.bookingChanged(booking, {
      customer: ["Booking #001 confirmed", "See you Thu 17 Dec, 10:00 AM."],
    });
    await settle();
    expect(smsService.sendSms).toHaveBeenCalledWith(
      "+2348000000101",
      "Firespot: Booking #001 confirmed. See you Thu 17 Dec, 10:00 AM.",
    );
  });

  it("texts nobody when only the shop has news", async () => {
    const { notifier, smsService } = setup();
    await notifier.bookingChanged(booking, { shop: ["A", "B"] });
    await settle();
    expect(smsService.sendSms).not.toHaveBeenCalled();
  });
});

describe("BookingNotifier.newRequest", () => {
  const request: any = {
    _id: new Types.ObjectId(),
    merchantId: new Types.ObjectId(),
    customerUserId: new Types.ObjectId(),
  };

  it("sends the alert to the shop alone, with the customer's photo", async () => {
    const { notifier, to, emit } = setup(false, true);

    await notifier.newRequest(request, "2 services . Thu 10:00 AM");

    expect(to).toHaveBeenCalledWith([
      `user-${String(request.merchantId)}`,
      String(request.merchantId),
    ]);
    expect(emit).toHaveBeenCalledWith("booking.requested", {
      id: String(request._id),
      line: "2 services . Thu 10:00 AM",
      photoUrl: "https://img/p.jpg",
    });
  });

  it("does nothing without a live server", async () => {
    const { notifier } = setup();
    await expect(
      notifier.newRequest(request, "1 service . Thu 10:00 AM"),
    ).resolves.toBeUndefined();
  });
});
