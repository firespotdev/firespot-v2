import {
  applyOrderEvent,
  OrderEvent,
  OrderSnapshot,
  OrderTransitionError,
} from "./order-state";

const at = new Date("2026-12-09T10:00:00Z");
const seller = { kind: "seller" as const, id: "m1", name: "Aliyah" };
const customer = { kind: "customer" as const, id: "c1", name: "Ada" };
const system = { kind: "system" as const };

function order(extra: Partial<OrderSnapshot> = {}): OrderSnapshot {
  return {
    status: "new",
    fulfilmentMode: "delivery",
    deliveredBy: null,
    changePending: false,
    ...extra,
  };
}

const run = (o: OrderSnapshot, event: OrderEvent, actor: object = seller) =>
  applyOrderEvent(o, event, { at, actor: actor as never });

describe("applyOrderEvent", () => {
  it("confirms a new order into preparing and reserves stock", () => {
    const before = order();
    const result = run(before, { type: "confirm" });
    expect(result.status).toBe("preparing");
    expect(result.effects).toEqual(["reserve_stock", "notify_customer"]);
    expect(result.timeline).toEqual({
      type: "confirmed",
      at,
      actor: seller,
    });
    expect(before.status).toBe("new");
  });

  it("won't confirm while a change is waiting on the customer", () => {
    expect(() =>
      run(order({ changePending: true }), { type: "confirm" }),
    ).toThrow(OrderTransitionError);
  });

  it("cancels on timeout with a refund that counts against the shop", () => {
    const result = run(order(), { type: "timeout" }, system);
    expect(result.status).toBe("cancelled");
    expect(result.patch).toEqual({
      cancellation: { by: "system", cause: "timeout", at },
    });
    expect(result.effects).toEqual([
      "refund_full",
      "count_against_shop",
      "notify_customer",
      "notify_seller",
    ]);
  });

  it("lets the customer cancel only while new, without counting it", () => {
    const result = run(order(), { type: "customer_cancel" }, customer);
    expect(result.status).toBe("cancelled");
    expect(result.effects).toEqual(["refund_full", "notify_seller"]);
    expect(() =>
      run(
        order({ status: "preparing" }),
        { type: "customer_cancel" },
        customer,
      ),
    ).toThrow(OrderTransitionError);
  });

  describe("seller cancel", () => {
    it.each(["new", "preparing", "ready"] as const)(
      "is allowed from %s with a reason",
      (status) => {
        const result = run(order({ status }), {
          type: "seller_cancel",
          reason: "out_of_stock",
        });
        expect(result.status).toBe("cancelled");
        expect(result.patch.cancellation).toEqual({
          by: "seller",
          cause: "seller_cancel",
          reason: "out_of_stock",
          at,
        });
        expect(result.effects).toContain("count_against_shop");
        expect(result.effects.includes("release_stock")).toBe(status !== "new");
      },
    );

    it("isn't allowed once the order is out for delivery", () => {
      expect(() =>
        run(order({ status: "on_the_way" }), {
          type: "seller_cancel",
          reason: "other",
        }),
      ).toThrow(OrderTransitionError);
    });
  });

  it("needs Delivery via chosen before a delivery order is ready", () => {
    expect(() =>
      run(order({ status: "preparing" }), { type: "mark_ready" }),
    ).toThrow("Choose who is delivering first");
    expect(
      run(order({ status: "preparing", deliveredBy: "self" }), {
        type: "mark_ready",
      }).status,
    ).toBe("ready");
    expect(
      run(order({ status: "preparing", fulfilmentMode: "pickup" }), {
        type: "mark_ready",
      }).status,
    ).toBe("ready");
  });

  it("sends a delivery order out with the rider link for a rider", () => {
    const rider = run(order({ status: "ready", deliveredBy: "rider" }), {
      type: "send_out",
    });
    expect(rider.status).toBe("on_the_way");
    expect(rider.patch).toEqual({ sentOutAt: at });
    expect(rider.effects).toEqual(["notify_customer", "send_rider_link"]);
    const self = run(order({ status: "ready", deliveredBy: "self" }), {
      type: "send_out",
    });
    expect(self.effects).toEqual(["notify_customer"]);
    expect(() =>
      run(order({ status: "ready", fulfilmentMode: "pickup" }), {
        type: "send_out",
      }),
    ).toThrow(OrderTransitionError);
  });

  describe("hand over", () => {
    const done = [
      "deduct_stock",
      "write_handover",
      "create_sale",
      "send_receipt",
    ];

    it("completes a delivery on the way by QR", () => {
      const result = run(order({ status: "on_the_way", deliveredBy: "self" }), {
        type: "hand_over",
        method: "qr",
      });
      expect(result.status).toBe("completed");
      expect(result.patch).toEqual({
        completedAt: at,
        handover: { method: "qr", by: seller, at },
      });
      expect(result.effects).toEqual(done);
    });

    it("completes a pickup that is ready by PIN", () => {
      const result = run(order({ status: "ready", fulfilmentMode: "pickup" }), {
        type: "hand_over",
        method: "pin",
      });
      expect(result.status).toBe("completed");
      expect(result.timeline.type).toBe("handed_over");
    });

    it("needs a reason, a name and a photo to hand over without a PIN", () => {
      const base = order({ status: "ready", fulfilmentMode: "pickup" });
      expect(() => run(base, { type: "hand_over", method: "no_pin" })).toThrow(
        "A reason, the collector's name and a photo are needed",
      );
      const result = run(base, {
        type: "hand_over",
        method: "no_pin",
        noPin: {
          reason: "someone_else_collecting",
          collectorName: "Tunde",
          photoUrl: "https://img/x.jpg",
        },
      });
      expect(result.patch.handover).toEqual({
        method: "no_pin",
        by: seller,
        at,
        noPin: {
          reason: "someone_else_collecting",
          collectorName: "Tunde",
          photoUrl: "https://img/x.jpg",
        },
      });
    });

    it("won't hand over a delivery that hasn't gone out", () => {
      expect(() =>
        run(order({ status: "ready", deliveredBy: "self" }), {
          type: "hand_over",
          method: "qr",
        }),
      ).toThrow(OrderTransitionError);
    });
  });

  it("auto-completes an own delivery left on the way", () => {
    const result = run(
      order({ status: "on_the_way", deliveredBy: "rider" }),
      { type: "auto_complete" },
      system,
    );
    expect(result.status).toBe("completed");
    expect(result.patch.handover).toEqual({ method: "auto", by: system, at });
    expect(result.effects).toEqual([
      "deduct_stock",
      "write_handover",
      "create_sale",
      "send_receipt",
      "notify_seller",
    ]);
    expect(() =>
      run(
        order({ status: "on_the_way", deliveredBy: "courier" }),
        {
          type: "auto_complete",
        },
        system,
      ),
    ).toThrow(OrderTransitionError);
  });

  it("cancels when the customer rejects a change, without counting it", () => {
    const result = run(
      order({ changePending: true }),
      { type: "reject_change" },
      customer,
    );
    expect(result.status).toBe("cancelled");
    expect(result.patch).toEqual({
      changePending: false,
      cancellation: { by: "customer", cause: "change_rejected", at },
    });
    expect(result.effects).toEqual(["refund_full", "notify_seller"]);
  });

  it("turns a paid draft into a new order", () => {
    const result = run(order({ status: "draft" }), { type: "pay" }, customer);
    expect(result.status).toBe("new");
    expect(result.effects).toEqual(["start_confirm_timer", "notify_seller"]);
  });

  it("archives a draft and nothing else", () => {
    expect(run(order({ status: "draft" }), { type: "archive" }).status).toBe(
      "archived",
    );
    expect(() => run(order(), { type: "archive" })).toThrow(
      OrderTransitionError,
    );
  });

  it("never moves a finished order", () => {
    for (const status of ["completed", "cancelled", "archived"] as const) {
      expect(() =>
        run(order({ status }), { type: "seller_cancel", reason: "other" }),
      ).toThrow(OrderTransitionError);
    }
  });
});
