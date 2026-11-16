/**
 * Thin emit abstraction. The API process plugs in its Socket.io server,
 * the worker plugs in a Redis emitter — both expose `.to(room).emit()`,
 * so services can broadcast without caring which process they run in.
 */
type Emitter = { to(room: string | string[]): { emit(event: string, ...args: unknown[]): unknown } };

let emitter: Emitter | null = null;

export function setEmitter(e: Emitter) {
  emitter = e;
}

export function emitToLab(labId: unknown, event: string, payload: unknown = {}) {
  emitter?.to(`lab:${String(labId)}`).emit(event, payload);
}

export function emitToUser(userId: unknown, event: string, payload: unknown = {}) {
  emitter?.to(`user:${String(userId)}`).emit(event, payload);
}
