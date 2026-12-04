// Generated from protocol.schema.json; do not edit.

export interface RuntimeBank {
  schemaVersion: 1;
  buildId: string;
  id: number;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  events: number[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  assets: number[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  dependencies: number[];
  budgetBytes: number;
  unloadPolicy: 'stop';
  [k: string]: unknown;
}
