const {
    apiGet,
    apiError,
    clip,
    errorText,
    findMediaUrl,
    isUrl,
    react,
    unwrap
} = require('../library/apiHelper');
const crypto = require('crypto');

function pretty(result) {
    if (result == null) return '';
    if (typeof result === 'string') return result;
    if (typeof result === 'number' || typeof result === 'boolean') return String(result);
    if (Array.isArray(result)) {
        return result.slice(0, 10).map((item, i) => {
            if (typeof item === 'string') return `${i + 1}. ${item}`;
            return `${i + 1}. ${JSON.stringify(item)}`;
        }).join('\n');
    }
    if (typeof result === 'object') {
        for (const key of ['shortUrl', 'shortened', 'translatedText', 'message', 'text', 'answer']) {
            if (typeof result[key] === 'string') return result[key];
        }
        return Object.entries(result)
            .filter(([, value]) => value != null && typeof value !== 'object')
            .slice(0, 15)
            .map(([key, value]) => `*${key}:* ${value}`)
            .join('\n');
    }
    return String(result);
}

function calculate(expression) {
    let safeExpression = String(expression || '')
        .replace(/[×x]/gi, '*')
        .replace(/÷/g, '/')
        .replace(/\bPI\b/gi, 'Math.PI');

    if (!safeExpression || !/^[0-9+\-*/().,\s%MathPI]+$/i.test(safeExpression)) {
        throw new Error('Invalid expression');
    }

    if (/[A-Za-z]/.test(safeExpression) && !safeExpression.includes('Math.PI')) {
        throw new Error('Invalid expression');
    }

    const result = Function(`"use strict"; return (${safeExpression})`)();
    if (!Number.isFinite(result)) throw new Error('Invalid result');
    return String(Number(result.toPrecision(12)));
}

function findViewOnceContent(message, depth = 0) {
    if (!message || typeof message !== 'object' || depth > 8) return null;
    for (const key of ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']) {
        const inner = message[key]?.message;
        if (inner) return inner;
    }
    for (const key of ['ephemeralMessage', 'documentWithCaptionMessage', 'deviceSentMessage']) {
        const inner = message[key]?.message;
        const found = findViewOnceContent(inner, depth + 1);
        if (found) return found;
    }
    return null;
}

function shortener({ command, aliases = [], endpoint, label }) {
    return {
        command,
        aliases,
        category: 'tools',
        description: `Shorten a URL with ${label}`,
        execute: async (sock, m, { text, prefix, reply }) => {
            const parts = String(text || '').trim().split(/\s+/);
            const url = parts.find(isUrl);
            if (!url) {
                return reply(`❌ Provide a URL.\nExample: ${prefix}${command} https://example.com`);
            }
            const name = parts.find(part => part !== url) || '';

            await react(sock, m, '🔗');
            try {
                const data = await apiGet(endpoint, { url, name }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                const result = unwrap(data);
                const shortUrl = result?.shortened || result?.shortUrl || result?.url || findMediaUrl(result);
                await reply(`🔗 *${label}*\n\n${shortUrl || pretty(result)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    };
}

module.exports = [
    shortener({ command: 'shorturl', aliases: ['tinyurl'], endpoint: '/shortener/tinyurl', label: 'TinyURL' }),
    shortener({ command: 'dagd', endpoint: '/shortener/dagd', label: 'Dagd' }),
    shortener({ command: 'vgd', endpoint: '/shortener/vgd', label: 'VGD' }),
    shortener({ command: 'tinube', endpoint: '/shortener/tinube', label: 'Tinube' }),
    shortener({ command: 'randomshort', aliases: ['rshort'], endpoint: '/shortener/random', label: 'Random Shortener' }),
    {
        command: 'translate',
        aliases: ['tr'],
        category: 'tools',
        description: 'Translate text to another language',
        execute: async (sock, m, { text, prefix, reply }) => {
            const parts = String(text || '').trim().split(/\s+/);
            if (!text) {
                return reply(`❌ Provide text.\nExample: ${prefix}translate fr hello world`);
            }

            let to = 'en';
            let source = text;
            if (parts.length > 1 && /^[a-z]{2}(-[A-Z]{2})?$/i.test(parts[0])) {
                to = parts[0];
                source = parts.slice(1).join(' ');
            }

            await react(sock, m, '🌐');
            try {
                const data = await apiGet('/translate', { text: source, to }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                const result = unwrap(data);
                const translated = result?.translatedText || pretty(result);
                await reply(`🌐 *Translate → ${to}*\n\n${clip(source, 1000)}\n\n➡️ *${clip(translated, 3000)}*`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'tempmail',
        aliases: ['tmpmail'],
        category: 'tools',
        description: 'Generate a temporary email address',
        execute: async (sock, m, { reply }) => {
            await react(sock, m, '📧');
            try {
                const data = await apiGet('/tempmail', {}, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`📧 *Temp Mail*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'inbox',
        aliases: ['tempinbox'],
        category: 'tools',
        description: 'Check a temporary email inbox',
        execute: async (sock, m, { text, prefix, reply }) => {
            if (!text) {
                return reply(`❌ Provide the temp email address.\nExample: ${prefix}inbox name@example.com`);
            }
            await react(sock, m, '📬');
            try {
                const data = await apiGet('/get_inbox_tempmail', { q: text.trim() }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`📬 *Inbox*\n\n${clip(pretty(unwrap(data)) || 'No messages.', 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'fancy',
        aliases: ['fancytext'],
        category: 'tools',
        description: 'Style text with fancy fonts',
        execute: async (sock, m, { text, prefix, reply }) => {
            const parts = String(text || '').trim().split(/\s+/);
            if (!text) {
                return reply(`❌ Provide text.\nExample: ${prefix}fancy hello`);
            }

            let style = 3;
            let source = text;
            if (parts.length > 1 && /^\d+$/.test(parts[0])) {
                style = Number(parts[0]);
                source = parts.slice(1).join(' ');
            }

            await react(sock, m, '✨');
            try {
                const data = await apiGet('/fancytext', { q: source, style }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`✨ *Fancy Text (style ${style})*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'ssweb',
        aliases: ['screenshot', 'webshot'],
        category: 'tools',
        description: 'Screenshot a website',
        execute: async (sock, m, { text, prefix, reply }) => {
            const url = String(text || '').trim().split(/\s+/).find(isUrl);
            if (!url) {
                return reply(`❌ Provide a website URL.\nExample: ${prefix}ssweb https://example.com`);
            }
            await react(sock, m, '📸');
            try {
                const data = await apiGet('/tool/screenshot', { url }, { timeout: 90000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                const imageUrl = findMediaUrl(data);
                if (!imageUrl) {
                    await react(sock, m, '❌');
                    return reply('🚫 Could not capture that website.');
                }
                await sock.sendMessage(m.chat, {
                    image: { url: imageUrl },
                    caption: `📸 ${clip(url, 200)}\n\n> Powered by Keith APIs`
                }, { quoted: m });
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'ip',
        aliases: ['iplookup'],
        category: 'tools',
        description: 'Lookup IP address details',
        execute: async (sock, m, { text, prefix, reply }) => {
            if (!text) {
                return reply(`❌ Provide an IP address.\nExample: ${prefix}ip 8.8.8.8`);
            }
            await react(sock, m, '🌍');
            try {
                const data = await apiGet('/ip/lookup', { q: text.trim() }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`🌍 *IP Lookup: ${clip(text, 60)}*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'onwa',
        aliases: ['onwhatsapp'],
        category: 'tools',
        description: 'Check if a number is on WhatsApp',
        execute: async (sock, m, { text, prefix, reply }) => {
            const number = String(text || '').replace(/[^0-9]/g, '');
            if (!number) {
                return reply(`❌ Provide a phone number.\nExample: ${prefix}onwa 254712345678`);
            }
            await react(sock, m, '🔎');
            try {
                const data = await apiGet('/onwhatsapp', { q: number }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`📱 *WhatsApp Check: ${number}*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'pp',
        aliases: ['profilepic', 'getpp'],
        category: 'tools',
        description: 'Download a WhatsApp profile picture',
        execute: async (sock, m, { text, prefix, reply }) => {
            const number = String(text || '').replace(/[^0-9]/g, '');
            if (!number) {
                return reply(`❌ Provide a phone number.\nExample: ${prefix}pp 254712345678`);
            }
            await react(sock, m, '🖼️');
            try {
                const data = await apiGet('/whatsapp/profile', { query: number }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                const result = unwrap(data);
                const imageUrl = findMediaUrl(result);
                if (!imageUrl) {
                    await react(sock, m, '❌');
                    return reply('🚫 No profile picture found or it is private.');
                }
                await sock.sendMessage(m.chat, {
                    image: { url: imageUrl },
                    caption: `📱 *Profile Picture: ${number}*\n\n> Powered by Keith APIs`
                }, { quoted: m });
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'walink',
        aliases: ['wame'],
        category: 'tools',
        description: 'Create a WhatsApp chat link',
        execute: async (sock, m, { text, prefix, reply }) => {
            const parts = String(text || '').trim().split(/\s+/);
            const number = parts.find(part => /^\+?\d{7,15}$/.test(part));
            if (!number) {
                return reply(`❌ Provide a phone number.\nExample: ${prefix}walink 254712345678 hello`);
            }
            const message = parts.filter(part => part !== number).join(' ') || 'Hello';

            await react(sock, m, '🔗');
            try {
                const data = await apiGet('/tools/walink', {
                    q: message,
                    number: number.replace(/[^0-9]/g, '')
                }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                const result = unwrap(data);
                const link = result?.shortUrl || result?.url || pretty(result);
                await reply(`🔗 *WhatsApp Link*\n\n${link}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'tempnumber',
        aliases: ['tmpnumber'],
        category: 'tools',
        description: 'Generate a temporary phone number',
        execute: async (sock, m, { reply }) => {
            await react(sock, m, '📱');
            try {
                const data = await apiGet('/tempnumber', {}, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`📱 *Temp Number*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'github',
        aliases: ['gh'],
        category: 'tools',
        description: 'Get GitHub followers or following',
        execute: async (sock, m, { text, prefix, reply }) => {
            const parts = String(text || '').trim().split(/\s+/);
            const mode = /^(following|followers)$/i.test(parts[0] || '') ? parts.shift().toLowerCase() : 'followers';
            const user = parts[0] || '';
            if (!user) {
                return reply(`❌ Provide a GitHub username.\nExample: ${prefix}github followers torvalds`);
            }

            await react(sock, m, '🐙');
            try {
                const data = await apiGet(`/github/${mode}`, { q: user }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`🐙 *GitHub ${mode}: ${clip(user, 60)}*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'ascii',
        aliases: ['asciiart'],
        category: 'tools',
        description: 'Generate ASCII art text',
        execute: async (sock, m, { text, prefix, reply }) => {
            if (!text) {
                return reply(`❌ Provide a prompt.\nExample: ${prefix}ascii dragon`);
            }
            await react(sock, m, '🔤');
            try {
                const data = await apiGet('/tools/ascii2', { q: text }, { timeout: 90000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`🔤 *ASCII: ${clip(text, 60)}*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    },
    {
        command: 'vv',
        aliases: ['viewonce'],
        category: 'tools',
        owner: true,
        description: 'View quoted view-once media',
        execute: async (sock, m, { reply }) => {
            const quotedMessage = m.quoted?.fakeObj;
            const content = findViewOnceContent(quotedMessage?.message);
            if (!quotedMessage || !content) {
                return reply('❌ Reply to a view-once photo, video, audio, or document.');
            }

            const type = Object.keys(content)[0];
            const media = content[type];
            const mediaTypes = {
                imageMessage: 'image',
                videoMessage: 'video',
                audioMessage: 'audio',
                stickerMessage: 'sticker',
                documentMessage: 'document'
            };
            const mediaType = mediaTypes[type];
            if (!mediaType) return reply('❌ This view-once message type is not supported.');

            await react(sock, m, '👁️');
            try {
                const buffer = await sock.downloadMediaMessage({
                    ...quotedMessage,
                    message: content
                }, 'buffer');
                const payload = mediaType === 'image' ? {
                    image: buffer,
                    caption: media.caption
                } : mediaType === 'video' ? {
                    video: buffer,
                    caption: media.caption,
                    mimetype: media.mimetype || 'video/mp4'
                } : mediaType === 'audio' ? {
                    audio: buffer,
                    mimetype: media.mimetype || 'audio/mp4',
                    ptt: Boolean(media.ptt)
                } : mediaType === 'sticker' ? {
                    sticker: buffer
                } : {
                    document: buffer,
                    caption: media.caption,
                    mimetype: media.mimetype || 'application/octet-stream',
                    fileName: media.fileName || 'document'
                };
                await sock.sendMessage(m.chat, payload, { quoted: m });
                await react(sock, m, '✅');
            } catch (error) {
                await react(sock, m, '❌');
                await reply(`❌ Could not download the quoted view-once media: ${error.message}`);
            }
        }
    },
    {
        command: 'calc',
        aliases: ['calculate', 'math'],
        category: 'tools',
        description: 'Calculate a basic math expression',
        execute: async (sock, m, { text, prefix, reply }) => {
            if (!text) {
                return reply(`❌ Provide an expression.\nExample: ${prefix}calc (25 * 4) + 10`);
            }
            await react(sock, m, '🧮');
            try {
                const result = calculate(text);
                await reply(`🧮 *Calculator*\n\n${clip(text, 500)} = *${result}*`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ Invalid expression. Use numbers and + - * / % ( ).`);
            }
        }
    },
    {
        command: 'base64',
        aliases: ['b64'],
        category: 'tools',
        description: 'Encode or decode Base64 text',
        execute: async (sock, m, { text, prefix, reply }) => {
            const parts = String(text || '').trim().split(/\s+/);
            const mode = /^(decode|d|encode|e)$/i.test(parts[0] || '') ? parts.shift().toLowerCase() : 'encode';
            const content = parts.join(' ').trim();
            if (!content) {
                return reply(`❌ Provide text.\nExample: ${prefix}base64 encode hello\n${prefix}base64 decode aGVsbG8=`);
            }

            await react(sock, m, '🔤');
            try {
                const result = mode.startsWith('d')
                    ? Buffer.from(content, 'base64').toString('utf8')
                    : Buffer.from(content, 'utf8').toString('base64');
                await reply(`🔤 *Base64 ${mode.startsWith('d') ? 'Decoded' : 'Encoded'}*\n\n${clip(result, 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply('❌ Could not process the Base64 text.');
            }
        }
    },
    {
        command: 'uuid',
        aliases: ['guid'],
        category: 'tools',
        description: 'Generate a random UUID',
        execute: async (sock, m, { reply }) => {
            await react(sock, m, '🎲');
            await reply(`🎲 *UUID*\n\n${crypto.randomUUID()}`);
            await react(sock, m, '✅');
        }
    },
    {
        command: 'exchange',
        aliases: ['currency'],
        category: 'tools',
        description: 'Get currency exchange rates',
        execute: async (sock, m, { text, reply }) => {
            const target = (text || 'KES').trim().split(/\s+/)[0].toUpperCase();
            await react(sock, m, '💱');
            try {
                const data = await apiGet('/finance/exchange', { q: target }, { timeout: 45000 });
                const err = apiError(data);
                if (err) {
                    await react(sock, m, '❌');
                    return reply(`🚫 ${err}`);
                }
                await reply(`💱 *Exchange Rate*\n\n${clip(pretty(unwrap(data)), 3500)}`);
                await react(sock, m, '✅');
            } catch (err) {
                await react(sock, m, '❌');
                await reply(`❌ ${errorText(err)}`);
            }
        }
    }
];
