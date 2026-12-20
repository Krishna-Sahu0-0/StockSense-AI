import { Socket } from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';

const denied = [];
function check(host) {
    if (host && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
        denied.push('external network attempt');
        throw new Error('Release test requires loopback');
    }
}

const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
    const params = Array.isArray(args[0]) ? args[0] : args;
    check(typeof params[0] === 'object' ? params[0].host : typeof params[1] === 'string' ? params[1] : undefined);
    return connect.apply(this, args);
};
for (const api of [dns, dns.promises]) {
    for (const method of ['resolveSrv', 'lookup']) {
        const original = api[method];
        api[method] = function (host, ...args) {
            check(host);
            return original.call(this, host, ...args);
        };
    }
}
syncBuiltinESMExports();
process.on('exit', () => {
    if (denied.length) process.exitCode = 1;
});
export default denied;
