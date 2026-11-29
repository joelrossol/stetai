/** The screens ask for data the way they ask a web server, so problems look the way a server's would. */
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
