/** A problem with something the screens asked for, whether a server answered or the studio in this window did. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: unknown,
  ) {
    super(message);
  }
}
export const missing = (what: string) => new ApiError(`That ${what} doesn’t exist.`, 404);
