import Peer, { type DataConnection } from 'peerjs';
import type { PartnerReaction, SyncPayload } from '../types';
import { applyIncomingSyncPayload, buildSyncPayload } from './delta';

export type PeerStatus = 'idle' | 'connecting' | 'ready' | 'error';

interface WireMessage {
  type: 'pact-sync' | 'pact-sync-ack' | 'pact-reaction';
  payload?: SyncPayload;
  reaction?: {
    checkInId: string;
    reaction: PartnerReaction;
  };
}

class P2PSyncManager {
  private peer: Peer | null = null;
  private status: PeerStatus = 'idle';
  private listeners = new Set<() => void>();
  private lastError: string | null = null;
  private onSyncReceivedCallback: ((summary: string) => void) | null = null;

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  setOnSyncReceived(cb: (summary: string) => void) {
    this.onSyncReceivedCallback = cb;
  }

  getStatus(): { status: PeerStatus; error: string | null } {
    return { status: this.status, error: this.lastError };
  }

  init(myPeerId: string) {
    if (this.peer && !this.peer.destroyed) return;

    this.status = 'connecting';
    this.lastError = null;
    this.notify();

    try {
      const peer = new Peer(myPeerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });

      peer.on('open', () => {
        this.status = 'ready';
        this.lastError = null;
        this.notify();
      });

      peer.on('connection', (conn) => {
        this.handleConnection(conn, true);
      });

      peer.on('error', (err) => {
        this.status = 'error';
        this.lastError = err.message || 'PeerJS connection error';
        this.notify();
      });

      peer.on('disconnected', () => {
        if (!peer.destroyed) {
          this.status = 'connecting';
          this.notify();
          try {
            peer.reconnect();
          } catch {
            // ignore reconnect errors when offline
          }
        }
      });

      this.peer = peer;
    } catch (err) {
      this.status = 'error';
      this.lastError =
        err instanceof Error ? err.message : 'Failed to initialize WebRTC';
      this.notify();
    }
  }

  private handleConnection(conn: DataConnection, autoReply: boolean) {
    conn.on('data', async (raw) => {
      const msg = raw as WireMessage;
      if (!msg || !msg.type) return;

      if (msg.type === 'pact-sync' && msg.payload) {
        const res = await applyIncomingSyncPayload(msg.payload);
        this.onSyncReceivedCallback?.(
          `Synced ${res.checkInsSynced} check-ins from ${res.partnerName}`
        );
        if (autoReply) {
          const replyPayload = await buildSyncPayload();
          conn.send({ type: 'pact-sync-ack', payload: replyPayload } satisfies WireMessage);
        }
      } else if (msg.type === 'pact-sync-ack' && msg.payload) {
        const res = await applyIncomingSyncPayload(msg.payload);
        this.onSyncReceivedCallback?.(
          `Two-way sync complete with ${res.partnerName}`
        );
      } else if (msg.type === 'pact-reaction' && msg.reaction) {
        const payload = await buildSyncPayload();
        payload.reactions = [msg.reaction];
        await applyIncomingSyncPayload(payload);
      }
    });
  }

  async syncWithPartner(partnerPeerId: string): Promise<string> {
    if (!this.peer || this.peer.destroyed) {
      throw new Error('Live P2P is offline. Use QR / Sync Link fallback.');
    }

    const payload = await buildSyncPayload();

    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(
          new Error(
            'Partner is offline or unreachable via WebRTC. Use QR / Sync Link instead.'
          )
        );
      }, 9000);

      const conn = this.peer!.connect(partnerPeerId, { reliable: true });
      this.handleConnection(conn, false);

      conn.on('open', () => {
        conn.send({ type: 'pact-sync', payload } satisfies WireMessage);
        window.clearTimeout(timeout);
        resolve('Sent live update! Waiting for partner ack...');
      });

      conn.on('error', (err) => {
        window.clearTimeout(timeout);
        reject(new Error(err.message || 'Could not connect to partner peer.'));
      });
    });
  }

  async syncAllPartnersSilent(partnerIds: string[]): Promise<void> {
    if (!this.peer || this.peer.destroyed || this.status !== 'ready') return;
    const realPartners = partnerIds.filter((id) => id !== 'pact-maya8842');
    await Promise.allSettled(
      realPartners.map((id) => this.syncWithPartner(id))
    );
  }

  destroy() {
    if (this.peer && !this.peer.destroyed) {
      this.peer.destroy();
    }
    this.peer = null;
    this.status = 'idle';
    this.notify();
  }
}

export const p2pManager = new P2PSyncManager();
