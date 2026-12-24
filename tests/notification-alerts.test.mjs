import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../owlet/static/owlet/shared/notification-alerts.js', import.meta.url), 'utf8');

function fixture(blocked = false) {
    const listeners = new Map(), timers = new Map();
    let plays = 0, timerId = 0, resumed = false;
    const document = {title:'Owlet', currentScript:{dataset:{soundUrl:'/pop.wav'}},
        addEventListener:(name, fn) => listeners.set(name, fn)};
    const node = () => ({gain:{setValueAtTime() {}, exponentialRampToValueAtTime() {}},
        frequency:{setValueAtTime() {}, exponentialRampToValueAtTime() {}},
        connect() { return this; }, start() { plays++; }, stop() {}});
    class AudioContext {
        get state() { return blocked && !resumed ? 'suspended' : 'running'; }
        get currentTime() { return 1; }
        get destination() { return {}; }
        createGain() { return node(); }
        createOscillator() { return node(); }
        resume() { resumed = true; return Promise.resolve(); }
    }
    vm.runInNewContext(source, {document, window:{AudioContext}, AudioContext,
        setTimeout:(fn, delay) => { timers.set(++timerId, {fn, delay}); return timerId; },
        clearTimeout:id => timers.delete(id)});
    return {document, timers, get plays() { return plays; },
        update:(count, id) => listeners.get('owlet:notification-unread')({detail:count, target:{dataset:{latestId:id}}}),
        gesture:() => { blocked = false; listeners.get('pointerdown')(); }};
}

test('one state drives title, new notifications and five-minute reminders', () => {
    const f = fixture();
    f.update(2, 10);
    assert.equal(f.document.title, 'Owlet • 2');
    assert.equal(f.plays, 2);
    f.update(2, 10);
    assert.equal(f.plays, 2);
    f.update(2, 11);
    assert.equal(f.plays, 4);
    assert.equal(f.timers.size, 1);
    const [id, timer] = [...f.timers][0];
    assert.equal(timer.delay, 300000);
    f.timers.delete(id); timer.fn();
    assert.equal(f.plays, 6);
    f.update(0, 11);
    assert.equal(f.document.title, 'Owlet');
    assert.equal(f.timers.size, 0);
});

test('suspended audio starts on user interaction', async () => {
    const f = fixture(true);
    f.update(1, 1);
    f.gesture();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.plays, 2);
});
