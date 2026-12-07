
export class DomainError extends Error {
  constructor(message, code, details) {
    super(message);

    this.name = "DomainError";
    this.code = code;
    if (details && typeof details === "object" && !Array.isArray(details)) {
      this.details = details;
    }
  }
}
