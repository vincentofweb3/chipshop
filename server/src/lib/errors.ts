// Consistent "this is real, not a silent fake success" error for routes that
// depend on infra we don't have yet (TapeRelay dev key, HQ container,
// deployed ChipShopMarket). Per the task brief: stubs must throw a clear
// error, never return a fabricated success.

export class NotImplementedError extends Error {
  readonly httpStatus = 501;
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}

export class BadRequestError extends Error {
  readonly httpStatus = 400;
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}

export class RateLimitedError extends Error {
  readonly httpStatus = 429;
  constructor(message: string) {
    super(message);
    this.name = "RateLimitedError";
  }
}
