import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';

const TURN_TTL_SECONDS = 60 * 60;
const DEFAULT_STUN = 'stun:stun.l.google.com:19302';

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/**
 * Servidores ICE para WebRTC. Con coturn usa credenciales temporales (`use-auth-secret`):
 *   username   = `${vencimiento}:${quien}`
 *   credential = base64(HMAC_SHA1(TURN_SECRET, username))
 * Sin TURN configurado devuelve solo STUN (alcanza en la misma red / desarrollo).
 */
@Injectable()
export class IceServersService {
  constructor(private readonly config: ConfigService) {}

  forPeer(subject: string): { iceServers: IceServer[] } {
    const stun = this.config.get<string>('STUN_URL') || DEFAULT_STUN;
    const iceServers: IceServer[] = [{ urls: split(stun) }];

    const turnUrl = this.config.get<string>('TURN_URL');
    const secret = this.config.get<string>('TURN_SECRET');
    if (turnUrl && secret) {
      const expires = Math.floor(Date.now() / 1000) + TURN_TTL_SECONDS;
      const username = `${expires}:${subject}`;
      const credential = createHmac('sha1', secret).update(username).digest('base64');
      iceServers.push({ urls: split(turnUrl), username, credential });
    }
    return { iceServers };
  }
}

function split(urls: string) {
  return urls
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
}
