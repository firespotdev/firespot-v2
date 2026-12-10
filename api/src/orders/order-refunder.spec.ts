import { Types } from "mongoose";
import { OrderRefunder } from "./order-refunder";

/** A jest matcher typed as unknown, so lint accepts it in objects. */
const like = (shape: object): unknown => expect.objectContaining(shape);

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function order(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    sequence: 3,
    status: "cancelled",
    total: 9025,
    paystackReference: "CHK-ABC",
    ...overrides,
  };
}

function setup(opts: { fails?: boolean; failed?: unknown[] } = {}) {
  const orderModel = {
    updateOne: jest.fn(() => Promise.resolve({})),
    find: jest.fn(() => ({ limit: () => exec(opts.failed ?? []) })),
  };
  const paystack = {
    createRefund: jest.fn(() =>
      opts.fails
        ? Promise.reject(new Error("Paystack is down"))
        : Promise.resolve({ id: 99, status: "pending" }),
    ),
  };
  const refunder = new OrderRefunder(orderModel as never, paystack as never);
  return { refunder, orderModel, paystack };
}

describe("OrderRefunder.full", () => {
  it("refunds the whole order and records it", async () => {
    const { refunder, orderModel, paystack } = setup();
    const o = order();
    await refunder.full(o);
    expect(paystack.createRefund).toHaveBeenCalledWith({
      transaction: "CHK-ABC",
      amount: 902500,
      customerNote: "Refund for order #003",
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      { _id: o._id },
      {
        $set: {
          refund: like({
            status: "pending",
            amount: 9025,
            paystackRefundId: 99,
            tries: 1,
          }),
        },
      },
    );
  });

  it("doesn't ask twice for a refund already under way", async () => {
    const { refunder, paystack } = setup();
    await refunder.full(
      order({ refund: { status: "pending", paystackRefundId: 5 } }),
    );
    expect(paystack.createRefund).not.toHaveBeenCalled();
  });

  it("records a refund Paystack refused so it can be retried", async () => {
    const { refunder, orderModel } = setup({ fails: true });
    await refunder.full(order());
    expect(orderModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        refund: like({
          status: "failed",
          error: "Paystack is down",
          tries: 1,
        }),
      },
    });
  });
});

describe("OrderRefunder.forChange", () => {
  it("refunds only the difference, on its own record", async () => {
    const { refunder, orderModel, paystack } = setup();
    const o = order({ status: "new", total: 10100 });
    await refunder.forChange(o, 4300);
    expect(paystack.createRefund).toHaveBeenCalledWith({
      transaction: "CHK-ABC",
      amount: 430000,
      customerNote: "Refund for the change to order #003",
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      { _id: o._id },
      {
        $set: {
          changeRefund: like({
            amount: 4300,
            status: "pending",
          }),
        },
      },
    );
  });
});

describe("OrderRefunder.retryFailed", () => {
  it("tries failed cancel and change refunds again", async () => {
    const failedChange = order({
      status: "preparing",
      total: 10100,
      changeRefund: { status: "failed", amount: 4300, tries: 1 },
    });
    const failedCancel = order({ refund: { status: "failed", tries: 2 } });
    const { refunder, paystack } = setup({
      failed: [failedChange, failedCancel],
    });
    await refunder.retryFailed();
    expect(paystack.createRefund).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 430000 }),
    );
    expect(paystack.createRefund).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 902500 }),
    );
  });
});

describe("OrderRefunder.handleWebhook", () => {
  it("marks the matching refund processed", async () => {
    const { refunder, orderModel } = setup();
    await refunder.handleWebhook("refund.processed", {
      id: 99,
      transaction: { reference: "CHK-ABC" },
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      { "refund.paystackRefundId": 99 },
      { $set: { "refund.status": "processed" } },
    );
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      { "changeRefund.paystackRefundId": 99 },
      { $set: { "changeRefund.status": "processed" } },
    );
  });

  it("matches a cancelled order by its payment when Paystack sends no id", async () => {
    const { refunder, orderModel } = setup();
    await refunder.handleWebhook("refund.failed", {
      transaction: { reference: "CHK-ABC" },
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      {
        paystackReference: "CHK-ABC",
        status: "cancelled",
        refund: { $exists: true },
      },
      { $set: { "refund.status": "failed" } },
    );
  });

  it("ignores refund states that aren't final", async () => {
    const { refunder, orderModel } = setup();
    await refunder.handleWebhook("refund.pending", { id: 99 });
    expect(orderModel.updateOne).not.toHaveBeenCalled();
  });
});
