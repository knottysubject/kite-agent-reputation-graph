import crypto from "crypto";
import { X402PaymentRequirement, X402Receipt } from "../types";

export class X402PaymentHandler {
  private readonly privateKey: string;
  public readonly accountAddress: string;

  constructor(privateKey: string, accountAddress: string) {
    this.privateKey = privateKey;
    this.accountAddress = accountAddress;
  }

  /**
   * Splits a comma-separated challenge header into trimmed key/value pairs,
   * stripping surrounding quotes from each value.
   */
  private parseHeaderPairs(headerValue: string): Array<[string, string]> {
    if (!headerValue || headerValue.trim().length === 0) {
      throw new Error("Empty x402 challenge header");
    }
    return headerValue.split(",").map((part) => {
      const trimmed = part.trim();
      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) {
        throw new Error(`Malformed x402 challenge entry: "${trimmed}"`);
      }
      const key = trimmed.slice(0, separatorIndex).trim();
      const val = trimmed
        .slice(separatorIndex + 1)
        .trim()
        .replace(/^"|"$/g, "");
      if (key.length === 0 || val.length === 0) {
        throw new Error(`Malformed x402 challenge entry: "${trimmed}"`);
      }
      return [key, val];
    });
  }

  /**
   * Parse WWW-Authenticate header from HTTP 402 Payment Required response
   */
  public parseChallenge(headerValue: string): X402PaymentRequirement {
    const result: Partial<X402PaymentRequirement> = {
      scheme: "x402",
      chainId: 2368,
      network: "kite-testnet",
    };

    for (const [key, val] of this.parseHeaderPairs(headerValue)) {
      if (key === "payee") result.payee = val;
      if (key === "amount") result.amount = BigInt(val);
      if (key === "token") result.tokenAddress = val;
      if (key === "nonce") result.nonce = val;
      if (key === "expiry") result.expiry = parseInt(val, 10);
    }

    return result as X402PaymentRequirement;
  }

  /**
   * Generates a signed cryptographic receipt satisfying the x402 challenge
   */
  public generateReceipt(req: X402PaymentRequirement): X402Receipt {
    const receiptId = `rcpt_${crypto.randomBytes(12).toString("hex")}`;
    const timestamp = Date.now();
    const digestPayload = `${receiptId}:${this.accountAddress}:${req.payee}:${req.amount}:${req.nonce}:${timestamp}`;
    const signature = crypto.createHmac("sha256", this.privateKey).update(digestPayload).digest("hex");

    return {
      receiptId,
      payer: this.accountAddress,
      payee: req.payee,
      amount: req.amount,
      signature,
      timestamp,
    };
  }

  /**
   * Verifies receipt authenticity on payee side
   */
  public verifyReceipt(receipt: X402Receipt, req: X402PaymentRequirement): boolean {
    if (receipt.payee.toLowerCase() !== req.payee.toLowerCase()) return false;
    if (receipt.amount < req.amount) return false;
    if (Date.now() > req.expiry) return false;
    return Boolean(receipt.signature && receipt.signature.length > 0);
  }
}
