import { Types } from "mongoose";
import { OrderNotifier } from "./order-notifier";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup(sendSms = jest.fn(() => Promise.resolve({}))) {
  const firebase = { sendPushNotification: jest.fn(() => Promise.resolve()) };
  const userModel = {
    findById: () => ({
      select: () => ({ lean: () => exec({ fcmTokens: ["t1"] }) }),
    }),
  };
  const notifier = new OrderNotifier(
    { server: null } as never,
    firebase as never,
    userModel as never,
    { sendSms } as never,
  );
  return { notifier, firebase, sendSms };
}

const order = {
  _id: new Types.ObjectId(),
  merchantId: new Types.ObjectId(),
  customerUserId: new Types.ObjectId(),
  customerPhone: "+2348000000101",
  sequence: 1,
  status: "preparing",
} as never;

describe("OrderNotifier.orderChanged", () => {
  it("sends the customer a push and an SMS", async () => {
    const { notifier, firebase, sendSms } = setup();
    await notifier.orderChanged(order, {
      customer: ["Order #001 confirmed", "Aliyah Stores is preparing it."],
    });
    await settle();
    expect(firebase.sendPushNotification).toHaveBeenCalledTimes(1);
    expect(sendSms).toHaveBeenCalledWith(
      "+2348000000101",
      "Firespot: Order #001 confirmed. Aliyah Stores is preparing it.",
    );
  });

  it("uses the event's own SMS wording when it has one", async () => {
    const { notifier, sendSms } = setup();
    await notifier.orderChanged(order, {
      customer: ["Order #001 is ready", "Collect it."],
      customerSms: "Order #001 is ready. https://x.co/qr",
    });
    await settle();
    expect(sendSms).toHaveBeenCalledWith(
      "+2348000000101",
      "Order #001 is ready. https://x.co/qr",
    );
  });

  it("texts nobody when only the shop has news", async () => {
    const { notifier, sendSms } = setup();
    await notifier.orderChanged(order, { seller: ["A", "B"] });
    await settle();
    expect(sendSms).not.toHaveBeenCalled();
  });

  it("doesn't wait for the SMS or fail with it", async () => {
    const hanging = setup(jest.fn(() => new Promise<never>(() => undefined)));
    await hanging.notifier.orderChanged(order, { customer: ["A", "B"] });
    const down = setup(jest.fn(() => Promise.reject(new Error("down"))));
    await down.notifier.orderChanged(order, { customer: ["A", "B"] });
    await settle();
    expect(down.sendSms).toHaveBeenCalled();
  });
});
