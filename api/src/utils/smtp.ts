/**
 * 极简 SMTP 客户端(零依赖)
 * 支持:AUTH LOGIN、SSL 直连(465)与 STARTTLS(587)
 * 适用:QQ 邮箱(smtp.qq.com)、163(smtp.163.com)等需授权码的邮箱
 *
 * 使用:
 *   const sent = await sendMail({
 *     host: 'smtp.qq.com', port: 465, secure: true,
 *     user: 'xxx@qq.com', pass: '授权码',
 *     from: 'xxx@qq.com', to: 'yyy@qq.com',
 *     subject: '标题', html: '<p>内容</p>'
 *   });
 */

import { connect, Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

export interface SmtpConfig {
  host: string;
  port: number;
  secure?: boolean;      // true=SSL 直连(465);false=STARTTLS 升级(587)
  user: string;          // 邮箱地址
  pass: string;          // 授权码(非登录密码)
  from: string;          // 发件人
  to: string;            // 收件人(多个用逗号分隔)
  subject: string;
  html: string;
}

const CRLF = '\r\n';
const TIMEOUT = 15_000;

export class SmtpError extends Error {}

type Phase =
  | 'connect' | 'ehlo' | 'starttls' | 'ehlo2'
  | 'auth-user' | 'auth-pass' | 'auth'
  | 'mail' | 'rcpt' | 'data' | 'send' | 'quit';

/** 发送邮件,成功返回 true */
export async function sendMail(cfg: SmtpConfig): Promise<boolean> {
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.to) {
    throw new SmtpError('SMTP 配置不完整(host/user/pass/to)');
  }
  return new Promise<boolean>((resolve, reject) => {
    let sock: Socket = connect({ host: cfg.host, port: cfg.port, timeout: TIMEOUT });
    let buffer = '';
    let phase: Phase = 'connect';
    let ehloCaps = '';

    const fail = (msg: string) => {
      try { sock.destroy(); } catch { /* ignore */ }
      reject(new SmtpError(msg));
    };

    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      while (buffer.includes(CRLF)) {
        const idx = buffer.indexOf(CRLF);
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const code = parseInt(line.slice(0, 3), 10);
        if (line.length >= 4 && line[3] === '-') {
          ehloCaps += line + '\n'; // 多行响应累积(能力列表)
          continue;
        }
        onReply(code, line);
        return;
      }
    };

    const say = (text: string) => sock.write(text + CRLF);

    const onReply = (code: number, line: string) => {
      if (code >= 400) {
        fail(`${code} ${line} (阶段: ${phase})`);
        return;
      }
      switch (phase) {
        case 'connect': {
          say('EHLO zhilan-ai');
          phase = 'ehlo';
          break;
        }
        case 'ehlo': {
          const canStartTls = ehloCaps.toLowerCase().includes('starttls');
          if (!cfg.secure && canStartTls) {
            say('STARTTLS');
            phase = 'starttls';
          } else {
            say('AUTH LOGIN');
            phase = 'auth-user';
          }
          break;
        }
        case 'starttls': {
          // 升级为 TLS
          const tls = tlsConnect({ socket: sock, rejectUnauthorized: false });
          sock = tls;
          buffer = '';
          ehloCaps = '';
          tls.on('data', onData);
          say('EHLO zhilan-ai');
          phase = 'ehlo2';
          break;
        }
        case 'ehlo2': {
          say('AUTH LOGIN');
          phase = 'auth-user';
          break;
        }
        case 'auth-user': {
          say(Buffer.from(cfg.user, 'utf8').toString('base64'));
          phase = 'auth-pass';
          break;
        }
        case 'auth-pass': {
          say(Buffer.from(cfg.pass, 'utf8').toString('base64'));
          phase = 'auth';
          break;
        }
        case 'auth': {
          say(`MAIL FROM:<${cfg.from || cfg.user}>`);
          phase = 'mail';
          break;
        }
        case 'mail': {
          say(`RCPT TO:<${cfg.to.split(',')[0]}>`);
          phase = 'rcpt';
          break;
        }
        case 'rcpt': {
          say('DATA');
          phase = 'data';
          break;
        }
        case 'data': {
          const headers = [
            `From: ${cfg.from || cfg.user}`,
            `To: ${cfg.to}`,
            `Subject: =?UTF-8?B?${Buffer.from(cfg.subject, 'utf8').toString('base64')}?=`,
            'MIME-Version: 1.0',
            'Content-Type: text/html; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
          ].join(CRLF);
          const body = Buffer.from(cfg.html, 'utf8').toString('base64').replace(/(.{76})/g, '$1' + CRLF);
          say(`${headers}${CRLF}${body}${CRLF}.`);
          phase = 'send';
          break;
        }
        case 'send': {
          say('QUIT');
          phase = 'quit';
          break;
        }
        case 'quit': {
          sock.destroy();
          resolve(true);
          break;
        }
      }
    };

    sock.on('data', onData);
    sock.on('error', (e) => fail(`网络错误: ${e.message}`));
    sock.on('timeout', () => fail('SMTP 连接超时'));
  });
}
