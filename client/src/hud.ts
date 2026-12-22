export class Hud {
  private readonly conn = document.getElementById('conn')!;
  private readonly pos = document.getElementById('pos')!;
  private readonly players = document.getElementById('players')!;
  private readonly ping = document.getElementById('ping')!;

  setConnection(online: boolean): void {
    this.conn.textContent = online ? 'online' : 'offline';
    this.conn.classList.toggle('online', online);
    this.conn.classList.toggle('offline', !online);
  }

  setPosition(x: number, y: number, z: number): void {
    this.pos.textContent = `${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`;
  }

  setPlayerCount(n: number): void {
    this.players.textContent = String(n);
  }

  setPing(ms: number | null): void {
    this.ping.textContent = ms == null ? '—' : `${Math.round(ms)} ms`;
  }
}
