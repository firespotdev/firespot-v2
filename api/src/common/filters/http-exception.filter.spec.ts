import { ArgumentsHost, BadRequestException, Logger } from "@nestjs/common";
import { AllExceptionsFilter } from "./http-exception.filter";

function run(exception: unknown) {
  const json = jest.fn<void, [Record<string, unknown>]>();
  const status = jest.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ method: "POST", url: "/api/v1/orders/checkout" }),
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return { status, body: json.mock.calls[0][0] };
}

describe("AllExceptionsFilter", () => {
  let logError: jest.SpyInstance;
  beforeEach(() => {
    logError = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("passes on the messages the API means to show", () => {
    const { status, body } = run(new BadRequestException("Wrong PIN"));
    expect(status).toHaveBeenCalledWith(400);
    expect(body.message).toBe("Wrong PIN");
  });

  it("never sends the text of an unexpected error to the client", () => {
    const { status, body } = run(
      new Error(
        "getaddrinfo ENOTFOUND ac-z53gahd-shard-00-00.example.mongodb.net",
      ),
    );
    expect(status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(body)).not.toMatch(/getaddrinfo|mongodb/);
    expect(body.message).toBe(
      "Something went wrong on our side. Please try again.",
    );
  });

  it("still logs the real error for us", () => {
    const error = new Error("getaddrinfo ENOTFOUND db.example");
    run(error);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining("getaddrinfo ENOTFOUND db.example"),
      error.stack,
    );
  });
});
