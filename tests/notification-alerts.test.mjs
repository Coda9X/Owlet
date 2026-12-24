import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../owlet/static/owlet/shared/notification-alerts.js', import.meta.url), 'utf8');

function fixture(blocked = false) {
    const listeners = new Map(), timers = new Map();
    let plays = 0, timerId = 0;
    const document = {title:'Owlet', currentScript:{dataset:{soundUrl:'/pop.wav'}},
        addEventListener:(name, fn) => listeners.set(name, fn)};
    class Audio {
        play() { plays++; return blocked ? Promise.reject({name:'NotAllowedError'}) : Promise.resolve(); }
    }
    vm.runInNewContext(source, {document, Audio,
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
    assert.equal(f.plays, 1);
    f.update(2, 10);
    assert.equal(f.plays, 1);
    f.update(2, 11);
    assert.equal(f.plays, 2);
    assert.equal(f.timers.size, 1);
    const [id, timer] = [...f.timers][0];
    assert.equal(timer.delay, 300000);
    f.timers.delete(id); timer.fn();
    assert.equal(f.plays, 3);
    f.update(0, 11);
    assert.equal(f.document.title, 'Owlet');
    assert.equal(f.timers.size, 0);
});

test('blocked autoplay is retried on user interaction', async () => {
    const f = fixture(true);
    f.update(1, 1);
    await Promise.resolve();
    f.gesture();
    assert.equal(f.plays, 2);
});
