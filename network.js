"use strict";

// Only the room owner's browser runs the simulation. The signaling service
// introduces browsers, and gameplay travels over their WebRTC data channels.
class RoomNetwork {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.links = new Map();
    this.closed = false;
  }

  open(code) {
    this.host = !code;
    this.code = code || Array.from(crypto.getRandomValues(new Uint8Array(6)),
      n => String.fromCharCode(65 + n % 26)).join("");
    const address = "tissue-battle-v2-" + this.code;
    const peer = new Peer(this.host ? address : undefined, { secure: true });
    this.peer = peer;
    this.timeout = setTimeout(() => this.fail("კავშირი ვერ დამყარდა. სცადე თავიდან."), 20000);
    peer.on("open", id => {
      if (this.closed || this.id) return;
      this.id = this.host ? "host" : id;
      if (this.host) this.connected();
      else this.attach("host", peer.connect(address, { reliable: true, serialization: "json" }));
    });
    peer.on("connection", connection => {
      if (!this.host || this.links.has(connection.peer) || connection.peer === "host") {
        connection.close();
        return;
      }
      this.attach(connection.peer, connection);
    });
    peer.on("error", error => {
      if (this.host && this.id && error.type === "webrtc") return;
      const messages = {
        "peer-unavailable": "ოთახი ვერ მოიძებნა. შეამოწმე კოდი.",
        "unavailable-id": "კოდი დაკავებულია. შექმენი ოთახი თავიდან."
      };
      this.fail(messages[error.type] || "კავშირის შეცდომა. სცადე თავიდან.");
    });
    peer.on("disconnected", () => {
      if (this.closed || peer.destroyed) return;
      if (this.host) peer.reconnect();
    });
  }

  connected() {
    clearTimeout(this.timeout);
    this.callbacks.open(this.id, this.code);
  }

  attach(id, link) {
    if (!link) return this.fail("კავშირი ვერ დამყარდა.");
    const drop = () => {
      if (this.closed || this.links.get(id) !== link) return;
      this.links.delete(id);
      if (this.host) this.callbacks.leave(id);
      else this.fail("ოთახთან კავშირი გაწყდა.");
    };
    link.on("open", () => {
      if (this.closed || this.links.size >= 9) {
        link.close();
        return;
      }
      this.links.set(id, link);
      if (!this.host) this.connected();
    });
    link.on("data", data => {
      if (!this.closed && this.links.get(id) === link && data && typeof data === "object") {
        this.callbacks.data(id, data);
      }
    });
    link.on("close", drop);
    link.on("error", drop);
  }

  send(id, data) {
    const link = this.links.get(id);
    if (!link?.open) return;
    if (data.type === "frame" && link.dataChannel.bufferedAmount > 65536) return;
    link.send(data);
  }

  broadcast(data) {
    for (const id of this.links.keys()) this.send(id, data);
  }

  fail(message) {
    if (!this.closed) this.callbacks.error(message);
  }

  close() {
    this.closed = true;
    clearTimeout(this.timeout);
    this.peer?.destroy();
    this.links.clear();
  }
}
