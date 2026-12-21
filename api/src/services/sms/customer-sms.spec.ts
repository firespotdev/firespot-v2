import { customerSms, localPhone, siteUrl } from "./customer-sms";

describe("customerSms", () => {
  it("joins the title and body under the Firespot name", () => {
    expect(customerSms(["Order #001 confirmed", "It's being prepared."])).toBe(
      "Firespot: Order #001 confirmed. It's being prepared.",
    );
  });

  it("keeps the title's own ending and puts the link last", () => {
    expect(
      customerSms(["How was your visit?", "Rate it"], "https://x.co/f"),
    ).toBe("Firespot: How was your visit? Rate it https://x.co/f");
  });

  it("uses plain characters, so the SMS isn't split into short parts", () => {
    expect(customerSms(["You didn’t pay", "₦5,000 · “Braids”"])).toBe(
      'Firespot: You didn\'t pay. NGN 5,000 - "Braids"',
    );
  });
});

describe("localPhone", () => {
  it("writes a Nigerian number the way people read it", () => {
    expect(localPhone("+2348023456789")).toBe("0802 345 6789");
    expect(localPhone("08023456789")).toBe("0802 345 6789");
  });

  it("leaves other numbers alone", () => {
    expect(localPhone("+447700900123")).toBe("+447700900123");
  });
});

describe("siteUrl", () => {
  const before = process.env.FRONTEND_URL;
  afterEach(() => {
    if (before === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = before;
  });

  it("puts the path on the web app's address", () => {
    process.env.FRONTEND_URL = "https://shop.test/";
    expect(siteUrl("/activity")).toBe("https://shop.test/activity");
  });
});
