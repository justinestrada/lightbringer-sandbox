import type { ClientMessage, PlayerState, ServerMessage } from './protocol';

export type NetworkHandlers = {
  onWelcome: (playerId: string, zoneId: string) => void;
  onSnapshot: (tick: number, players: PlayerState[]) => void;
  onPlayerJoined: (player: PlayerState) => void;
  onPlayerLeft: (playerId: string) => void;
  onConnectionChange: (connected: boolean) => void;
  onPing: (ms: number) => void;
};

export class GameSocket {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private intentionalClose = false;

  constructor(
    private readonly handlers: NetworkHandlers,
    private readonly playerName: string,
  ) {}

  connect(): void {
    this.intentionalClose = false;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${location.host}/ws`;
    this.ws = new WebSocket(url);

    this.ws.addEventListener('open', () => {
      this.handlers.onConnectionChange(true);
      this.send({ type: 'join', name: this.playerName });
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping', client_time: performance.now() });
      }, 2000);
    });

    this.ws.addEventListener('message', (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      this.dispatch(msg);
    });

    this.ws.addEventListener('close', () => {
      this.handlers.onConnectionChange(false);
      if (this.pingTimer != null) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.intentionalClose) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      }
    });

    this.ws.addEventListener('error', () => {
      this.ws?.close();
    });
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer != null) clearTimeout(this.reconnectTimer);
    if (this.pingTimer != null) clearInterval(this.pingTimer);
    this.ws?.close();
  }

  send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private dispatch(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome':
        this.handlers.onWelcome(msg.player_id, msg.zone_id);
        break;
      case 'snapshot':
        this.handlers.onSnapshot(msg.tick, msg.players);
        break;
      case 'player_joined':
        this.handlers.onPlayerJoined(msg.player);
        break;
      case 'player_left':
        this.handlers.onPlayerLeft(msg.player_id);
        break;
      case 'pong':
        this.handlers.onPing(Math.max(0, performance.now() - msg.client_time));
        break;
      case 'error':
        console.warn('[server]', msg.message);
        break;
    }
  }
}
