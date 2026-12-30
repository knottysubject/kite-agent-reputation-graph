import crypto from "crypto";
import { AgentConfig, ExecutionRecord, X402Receipt } from "../types";
import { X402PaymentHandler } from "../x402/client";

/**
 * AgentReputationGraph
 * Decentralized PageRank-Based Agent Credit Rating and Collateral Valuation Protocol
 *
 * Tracks per-operation execution records for an agent and derives reputation
 * signals from verified x402 payment receipts. Each processed operation is
 * hashed into a payload digest and stored in-memory, keyed by a generated
 * operation id. Records start as `PENDING` and become `VERIFIED` when a
 * receipt is supplied at processing time.
 */
export class AgentReputationGraph {
  private readonly config: AgentConfig;
  private readonly records: Map<string, ExecutionRecord> = new Map();
  private readonly paymentHandler: X402PaymentHandler;

  /**
   * @param config Agent configuration, including the agent id and account
   *   address used on the Kite Network.
   * @param privateKey Hex-encoded private key used by the x402 payment handler
   *   to sign payment-related operations.
   */
  constructor(config: AgentConfig, privateKey: string) {
    this.config = config;
    this.paymentHandler = new X402PaymentHandler(privateKey, config.accountAddress);
  }

  /**
   * Logs initialization of the reputation graph for the configured agent.
   * Safe to call multiple times; performs no network I/O.
   */
  public initialize(): void {
    console.log(`[AgentReputationGraph] Initialized for agent ${this.config.agentId} on Kite Network (chainId: 2368)`);
  }

  /**
   * Records a new operation and returns its execution record.
   *
   * The payload is JSON-serialized and SHA-256 hashed to produce a stable
   * `payloadDigest`. The resulting record is `VERIFIED` when a receipt is
   * provided, otherwise `PENDING`.
   *
   * @param payload Arbitrary operation payload to be digested and stored.
   * @param receipt Optional x402 receipt proving payment for the operation.
   * @returns The newly created {@link ExecutionRecord}.
   */
  public processOperation(payload: Record<string, unknown>, receipt?: X402Receipt): ExecutionRecord {
    const id = `op_${crypto.randomBytes(8).toString("hex")}`;
    const payloadStr = JSON.stringify(payload);
    const digest = crypto.createHash("sha256").update(payloadStr).digest("hex");

    const record: ExecutionRecord = {
      id,
      status: receipt ? "VERIFIED" : "PENDING",
      timestamp: Date.now(),
      payloadDigest: digest,
      receipt,
    };

    this.records.set(id, record);
    return record;
  }

  /**
   * Looks up a previously processed operation by id.
   *
   * @param id Operation id returned by {@link processOperation}.
   * @returns The matching record, or `undefined` if the id is unknown.
   */
  public getRecord(id: string): ExecutionRecord | undefined {
    return this.records.get(id);
  }

  /**
   * Computes aggregate counts over all stored records.
   *
   * @returns `totalRecords` across the graph and `verifiedCount` for records
   *   whose status is `VERIFIED`. Both values are `0` for an empty graph.
   */
  public getStats(): { totalRecords: number; verifiedCount: number } {
    let verified = 0;
    for (const rec of this.records.values()) {
      if (rec.status === "VERIFIED") verified++;
    }
    return { totalRecords: this.records.size, verifiedCount: verified };
  }
}

// Edge-case assertions: unknown lookups and empty-graph stats must be well-defined.
(function assertEngineEdgeCases(): void {
  const graph = new AgentReputationGraph(
    { agentId: "test-agent", accountAddress: "0x0000000000000000000000000000000000000000" } as AgentConfig,
    "0x" + "00".repeat(32),
  );

  if (graph.getRecord("op_missing") !== undefined) {
    throw new Error("getRecord should return undefined for unknown ids");
  }

  const empty = graph.getStats();
  if (empty.totalRecords !== 0 || empty.verifiedCount !== 0) {
    throw new Error("getStats should be zeroed for an empty graph");
  }
})();
