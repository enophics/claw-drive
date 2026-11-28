/**
 * Public face of the canonical Claw simulation protocol. The schema
 * definitions live in `../simulation/protocol.ts`; protocol updates copied
 * from Claw land there and surface here unchanged.
 */
export { Backend, Frontend, Handshake, JsonRpc } from "../simulation/protocol.js"
export * as SimulationProtocol from "../simulation/protocol.js"
