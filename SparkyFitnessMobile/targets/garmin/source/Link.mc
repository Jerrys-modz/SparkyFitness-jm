import Toybox.Application.Storage;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

// The protocol's message types and version (agent-docs/garmin.md). A receiver
// ignores types and keys it does not know, so a newer phone stays readable.
// The background service reads them too (Inbound).
(:background)
module Protocol {
    const VERSION = 1;

    const KEY_TYPE = "type";
    const KEY_VERSION = "v";

    // Phone to watch.
    const TYPE_SNAPSHOT = "snapshot";
    const TYPE_ACCOUNT_CLEARED = "accountCleared";

    // Watch to phone.
    const TYPE_REQUEST_CONTEXT = "requestContext";
    const TYPE_SET_COMPLETED = "setCompleted";
    const TYPE_SET_UNCOMPLETED = "setUncompleted";
    const TYPE_WORKOUT_STOP = "workoutStop";
    const TYPE_WORKOUT_DISCARD = "workoutDiscard";
    const TYPE_WORKOUT_EFFORT = "workoutEffort";
    const TYPE_WATER_INTAKE = "waterIntake";
    const TYPE_CHECK_IN = "checkIn";
    const TYPE_FAST_START = "fastStart";
    const TYPE_FAST_END = "fastEnd";
    const TYPE_MEDICATION_TAKEN = "medicationTaken";
}

typedef OutboundMessage as Dictionary<Communications.TransmitKeyType, Communications.TransmitType>;

// The watch's side of the Connect IQ mailbox. Phone messages are handed over
// one call each, including any that waited while the app was closed; sends go
// out one at a time, because the next transmit should not start before the
// previous one has reported back.
class Link {
    // Nothing the watch sends today is worth holding a long line for: the
    // phone resends everything when the watch connects or asks.
    private const MAX_QUEUED = 8;

    private var _queue as Array<OutboundMessage>;
    private var _sending as Boolean;
    // Asked for everything again after a message that could not be stored,
    // and nothing has been stored since.
    private var _askedAfterFailure as Boolean;

    function initialize() {
        _queue = [] as Array<OutboundMessage>;
        _sending = false;
        _askedAfterFailure = false;
    }

    // Registering also delivers whatever waited in the mailbox; then the
    // phone is asked for a fresh snapshot, since it cannot know the app
    // opened.
    function start() as Void {
        Communications.registerForPhoneAppMessages(method(:onPhoneMessage));
        BackgroundRegistration.register();
        requestContext();
        flushOutbox();
    }

    // One request waiting in the line is enough: the phone answers each one
    // with its whole snapshot. Answers whether a request is now waiting to go
    // out (false when the line was full and it was dropped).
    function requestContext() as Boolean {
        for (var i = 0; i < _queue.size(); i++) {
            var queuedType = _queue[i].get(Protocol.KEY_TYPE);
            if (queuedType instanceof Lang.String && queuedType.equals(Protocol.TYPE_REQUEST_CONTEXT)) {
                return true;
            }
        }
        SyncRequest.markRequested();
        return send({
            Protocol.KEY_TYPE => Protocol.TYPE_REQUEST_CONTEXT,
            Protocol.KEY_VERSION => Protocol.VERSION
        } as OutboundMessage);
    }

    // ---- Workout writes. A set logged on the wrist must reach the phone, so
    // these are kept in an outbox (Storage) until a transmit succeeds, and
    // sent again when the app opens or the next one goes out. The phone
    // applies each `clientId` once, so a resend after a lost confirmation is
    // harmless. ----

    private const KEY_OUTBOX = "outbox";
    private const MAX_OUTBOX = 60;

    function sendSetCompleted(sessionId as String, setId as String, reps as Number?, weightKg as Double?, seconds as Number?) as Void {
        var message = workoutMessage(Protocol.TYPE_SET_COMPLETED, sessionId);
        message.put("setId", setId);
        if (reps != null) {
            message.put("reps", reps);
        }
        if (weightKg != null) {
            message.put("weightKg", weightKg);
        }
        if (seconds != null) {
            // The phone reads a timed set's length as `duration`.
            message.put("duration", seconds);
        }
        enqueueWrite(message);
    }

    function sendSetUncompleted(sessionId as String, setId as String) as Void {
        var message = workoutMessage(Protocol.TYPE_SET_UNCOMPLETED, sessionId);
        message.put("setId", setId);
        enqueueWrite(message);
    }

    function sendWorkoutStop(sessionId as String) as Void {
        enqueueWrite(workoutMessage(Protocol.TYPE_WORKOUT_STOP, sessionId));
    }

    // How hard the wearer found the workout, 1 to 10.
    function sendWorkoutEffort(sessionId as String, rating as Number) as Void {
        var message = workoutMessage(Protocol.TYPE_WORKOUT_EFFORT, sessionId);
        message.put("rating", rating);
        enqueueWrite(message);
    }

    function sendWorkoutDiscard(sessionId as String) as Void {
        enqueueWrite(workoutMessage(Protocol.TYPE_WORKOUT_DISCARD, sessionId));
    }

    // One drink of the phone's container, for today.
    function sendWaterIntake(containerId as Number) as Void {
        var message = dayMessage(Protocol.TYPE_WATER_INTAKE);
        message.put("containerId", containerId);
        message.put("entryDate", SnapshotStore.today());
        enqueueWrite(message);
    }

    // Today's weight in kg. Body fat is left out, so the phone keeps the
    // day's own.
    function sendCheckIn(weightKg as Double) as Void {
        var message = dayMessage(Protocol.TYPE_CHECK_IN);
        message.put("weightKg", weightKg);
        message.put("entryDate", SnapshotStore.today());
        enqueueWrite(message);
    }

    // `presetId` is one of the phone's fasting presets ("16-8").
    function sendFastStart(presetId as String) as Void {
        var message = dayMessage(Protocol.TYPE_FAST_START);
        message.put("presetId", presetId);
        enqueueWrite(message);
    }

    // Ticks a dose, or takes the tick back.
    function sendMedication(medicationId as String, scheduleId as String, taken as Boolean) as Void {
        var message = dayMessage(Protocol.TYPE_MEDICATION_TAKEN);
        message.put("medicationId", medicationId);
        message.put("scheduleId", scheduleId);
        message.put("taken", taken);
        message.put("entryDate", SnapshotStore.today());
        enqueueWrite(message);
    }

    function sendFastEnd() as Void {
        enqueueWrite(dayMessage(Protocol.TYPE_FAST_END));
    }

    // A write for the account the watch holds, with no workout session.
    private function dayMessage(type as String) as Dictionary<String, Object> {
        var message = workoutMessage(type, "");
        message.remove("sessionId");
        message.put("ownerId", SnapshotStore.owner());
        return message;
    }

    private function workoutMessage(type as String, sessionId as String) as Dictionary<String, Object> {
        var now = Time.now().value();
        return {
            Protocol.KEY_TYPE => type,
            Protocol.KEY_VERSION => Protocol.VERSION,
            "sessionId" => sessionId,
            // Unique per send, so the phone can drop a repeat.
            "clientId" => "garmin-" + now.toString() + "-" + System.getTimer().toString()
        } as Dictionary<String, Object>;
    }

    private function enqueueWrite(message as Dictionary<String, Object>) as Void {
        var box = readOutbox();
        if (box.size() >= MAX_OUTBOX) {
            box = box.slice(1, null) as Array<Dictionary<String, Object>>;
        }
        box.add(message);
        SnapshotStore.writeValue(KEY_OUTBOX, box as Storage.ValueType);
        flushOutbox();
    }

    // Starts sending what waits (an entry already in the line is not queued
    // twice); each success removes its entry and sends the next.
    function flushOutbox() as Void {
        var box = readOutbox();
        for (var i = 0; i < box.size(); i++) {
            var id = Wire.string(box[i].get("clientId"));
            if (id != null && !isQueued(id)) {
                send(box[i] as OutboundMessage);
            }
        }
    }

    private function isQueued(clientId as String) as Boolean {
        for (var i = 0; i < _queue.size(); i++) {
            var id = _queue[i].get("clientId");
            if (id instanceof Lang.String && id.equals(clientId)) {
                return true;
            }
        }
        return false;
    }

    private function readOutbox() as Array<Dictionary<String, Object>> {
        var stored = SnapshotStore.readValue(KEY_OUTBOX);
        var list = Wire.array(stored);
        var box = [] as Array<Dictionary<String, Object>>;
        if (list == null) {
            return box;
        }
        for (var i = 0; i < list.size(); i++) {
            var entry = Wire.dictionary(list[i]);
            if (entry != null) {
                box.add(entry as Dictionary<String, Object>);
            }
        }
        return box;
    }

    private function removeFromOutbox(clientId as String) as Void {
        var box = readOutbox();
        var next = [] as Array<Dictionary<String, Object>>;
        for (var i = 0; i < box.size(); i++) {
            var id = Wire.string(box[i].get("clientId"));
            if (id == null || !id.equals(clientId)) {
                next.add(box[i]);
            }
        }
        if (next.size() == 0) {
            SnapshotStore.deleteValue(KEY_OUTBOX);
        } else {
            SnapshotStore.writeValue(KEY_OUTBOX, next as Storage.ValueType);
        }
    }

    // Messages arrive in order here; one the background service already
    // applied is dropped (Inbound.apply).
    function onPhoneMessage(msg as Communications.PhoneAppMessage) as Void {
        var result = Inbound.apply(msg.data);
        var stored = result == Inbound.SNAPSHOT || result == Inbound.ACCOUNT_CLEARED;
        if (stored || result == Inbound.STORAGE_FAILED) {
            // The phone answers a request with one whole message, so the page
            // stops saying it is waiting.
            SyncRequest.clear();
            NutrientList.refresh();
            WorkoutActions.reconcileWithPhone();
            WatchUi.requestUpdate();
        }
        if (stored) {
            _askedAfterFailure = false;
        } else if (result == Inbound.STORAGE_FAILED && !_askedAfterFailure) {
            // The phone counts the message as delivered and does not resend
            // a topic it thinks the watch has, so the watch asks for
            // everything again; once until something is stored, so a store
            // that stays full does not answer each resend with a request. Only
            // a request that is waiting to go out counts (onTransmitDone).
            _askedAfterFailure = requestContext();
        }
    }

    // Answers whether the message joined the line.
    private function send(message as OutboundMessage) as Boolean {
        if (_queue.size() >= MAX_QUEUED) {
            System.println("Link: send queue full, dropping a message");
            return false;
        }
        _queue.add(message);
        transmitNext();
        return true;
    }

    private function transmitNext() as Void {
        if (_sending || _queue.size() == 0) {
            return;
        }
        _sending = true;
        Communications.transmit(_queue[0], null, new LinkListener(method(:onTransmitDone)));
    }

    // A failed request is dropped: the phone resends the snapshot when the
    // watch reconnects anyway. A workout write stays in the outbox and is sent
    // again (flushOutbox) when the app opens or the next one gets through.
    function onTransmitDone(delivered as Boolean) as Void {
        if (!delivered) {
            System.println("Link: transmit failed");
            // A request that never left gets no answer: the page says what to
            // do at once instead of waiting.
            var type = _queue[0].get(Protocol.KEY_TYPE);
            if (type instanceof Lang.String && type.equals(Protocol.TYPE_REQUEST_CONTEXT)) {
                SyncRequest.clear();
                WatchUi.requestUpdate();
                // Whichever failure it answered, the phone never heard it, so
                // the next one may ask again.
                _askedAfterFailure = false;
            }
        }
        var sentId = _queue[0].get("clientId");
        _queue = _queue.slice(1, null) as Array<OutboundMessage>;
        _sending = false;
        if (delivered && sentId instanceof Lang.String) {
            removeFromOutbox(sentId);
            // Whatever waited behind a lost connection follows now.
            flushOutbox();
        }
        transmitNext();
    }
}

// Reports one transmit's outcome back to the Link.
class LinkListener extends Communications.ConnectionListener {
    private var _done as Method(delivered as Boolean) as Void;

    function initialize(done as Method(delivered as Boolean) as Void) {
        ConnectionListener.initialize();
        _done = done;
    }

    function onComplete() as Void {
        _done.invoke(true);
    }

    function onError() as Void {
        _done.invoke(false);
    }
}
