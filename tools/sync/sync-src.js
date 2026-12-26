/*
 * Shared-trip sync for Bird Log, using Cloud Firestore.
 * Bundled into js/sync.js by `npm run build` in this folder. Edit this file, not the bundle.
 *
 * Data model (see firestore.rules):
 *   trips/{tripId}                     name, location, start, end, notes, created, updated
 *   trips/{tripId}/sightings/{key}     name, sci, count, heard, star, notes, first, custom, lat, lon, by, tripId, updated
 *   journeys/{journeyId}               name, start, end, notes, created, updated, tripIds (shared trips in it)
 *
 * One document per species per trip, keyed by the species name. Counts change with
 * increment(), so two people logging the same bird at once both count.
 */
import { initializeApp } from 'firebase/app';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  collection, collectionGroup, doc, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch, getDocs,
  increment, serverTimestamp, arrayUnion, arrayRemove
} from 'firebase/firestore';

const params = new URLSearchParams(location.search);
const emulator = params.get('emulator'); // e.g. ?emulator=127.0.0.1:8080 for local testing
const config = emulator ? { projectId: 'demo-bdlog', apiKey: 'demo-key', appId: 'demo-app' } : window.FIREBASE_CONFIG;

let db = null;
let onError = () => {};

function init() {
  if (db) return db;
  const app = initializeApp(config);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (emulator) {
    const [host, port] = emulator.split(':');
    connectFirestoreEmulator(db, host, Number(port));
  }
  return db;
}

const key = name => 's-' + String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const tripRef = id => doc(db, 'trips', id);
const journeyRef = id => doc(db, 'journeys', id);
const sightRef = (tripId, name) => doc(db, 'trips', tripId, 'sightings', key(name));
const defined = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
const fail = what => err => {
  // A sighting someone else removed can't be updated; that's not worth reporting.
  if (err && err.code === 'not-found') return;
  onError(`${what}: ${err && err.message ? err.message : err}`);
};

function tripData(t) {
  return {
    name: String(t.name || 'Untitled trip'), location: t.location || '', start: t.start || '', end: t.end || '',
    notes: t.notes || '', created: t.created || new Date().toISOString(), updated: serverTimestamp()
  };
}
function journeyData(j) {
  return {
    name: String(j.name || 'Untitled journey'), start: j.start || '', end: j.end || '', notes: j.notes || '',
    created: j.created || new Date().toISOString(), updated: serverTimestamp()
  };
}
function fullSighting(tripId, s) {
  return defined({
    name: s.name, sci: s.sci || '', count: Math.max(0, s.count | 0), heard: !!s.heard, star: !!s.star,
    notes: s.notes || '', first: s.first, custom: !!s.custom, lat: s.lat, lon: s.lon, by: s.by,
    tripId, updated: serverTimestamp()
  });
}

const BirdSync = {
  enabled: !!(config && config.projectId),
  key,

  /** Listen to all shared trips, their sightings and shared journeys. Callbacks get plain objects. */
  start({ onTrips, onSightings, onJourneys, onStatus, onFail }) {
    init();
    if (onFail) onError = onFail;
    const meta = { trips: null, sightings: null, journeys: null };
    const status = () => {
      const m = Object.values(meta);
      if (m.some(x => !x)) return;
      const offline = m.some(x => x.fromCache);
      const pending = m.some(x => x.hasPendingWrites);
      onStatus && onStatus(offline ? 'offline' : pending ? 'syncing' : 'synced');
    };
    onSnapshot(collection(db, 'journeys'), { includeMetadataChanges: true }, snap => {
      meta.journeys = snap.metadata;
      onJourneys(snap.docs.map(d => ({ ...d.data(), id: d.id })), snap.metadata.fromCache);
      status();
    }, err => {
      // Don't let a journeys problem (e.g. old database rules) hold up the trips status.
      meta.journeys = { fromCache: false, hasPendingWrites: false };
      status();
      fail('Could not load shared journeys')(err);
    });
    onSnapshot(collection(db, 'trips'), { includeMetadataChanges: true }, snap => {
      meta.trips = snap.metadata;
      onTrips(snap.docs.map(d => ({ ...d.data(), id: d.id })), snap.metadata.fromCache);
      status();
    }, fail('Could not load shared trips'));
    onSnapshot(collectionGroup(db, 'sightings'), { includeMetadataChanges: true }, snap => {
      meta.sightings = snap.metadata;
      onSightings(snap.docs.map(d => d.data()).filter(s => s && s.name && s.tripId), snap.metadata.fromCache);
      status();
    }, fail('Could not load shared sightings'));
  },

  /** Upload a private trip and all its sightings, making it shared. */
  shareTrip(t) {
    const batch = writeBatch(db);
    batch.set(tripRef(t.id), tripData(t));
    t.sightings.slice(0, 450).forEach(s => batch.set(sightRef(t.id, s.name), fullSighting(t.id, s)));
    return batch.commit().catch(fail('Sharing failed'));
  },

  updateTrip(t) {
    return setDoc(tripRef(t.id), tripData(t), { merge: true }).catch(fail('Could not save trip'));
  },

  /** Delete a shared trip for everyone. */
  async deleteTrip(tripId) {
    try {
      const snap = await getDocs(collection(db, 'trips', tripId, 'sightings'));
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.delete(d.ref));
      batch.delete(tripRef(tripId));
      await batch.commit();
    } catch (e) { fail('Could not delete trip')(e); }
  },

  /** Log a species: creates it or adds one to its count. Never touches notes or flags. */
  addSighting(tripId, s, isNew) {
    const data = defined({ name: s.name, sci: s.sci || '', custom: !!s.custom, tripId, count: increment(1), updated: serverTimestamp() });
    if (isNew) Object.assign(data, defined({ first: s.first, by: s.by }));
    return setDoc(sightRef(tripId, s.name), data, { merge: true }).catch(fail('Could not save sighting'));
  },

  changeCount(tripId, name, delta) {
    return updateDoc(sightRef(tripId, name), { count: increment(delta), updated: serverTimestamp() }).catch(fail('Could not save count'));
  },

  /** Change some fields of a sighting: heard, star, notes, lat, lon. */
  setFields(tripId, name, fields) {
    return updateDoc(sightRef(tripId, name), { ...fields, updated: serverTimestamp() }).catch(fail('Could not save sighting'));
  },

  /** Write a whole sighting, e.g. to undo a removal. */
  putSighting(tripId, s) {
    return setDoc(sightRef(tripId, s.name), fullSighting(tripId, s)).catch(fail('Could not save sighting'));
  },

  /** Share a journey. tripIds are the (already shared) trips in it. */
  shareJourney(j, tripIds) {
    return setDoc(journeyRef(j.id), { ...journeyData(j), tripIds: [...new Set(tripIds)].slice(0, 500) }).catch(fail('Sharing failed'));
  },
  updateJourney(j) {
    return setDoc(journeyRef(j.id), journeyData(j), { merge: true }).catch(fail('Could not save journey'));
  },
  /** Delete a shared journey for everyone. Its trips are kept. */
  deleteJourney(id) {
    return deleteDoc(journeyRef(id)).catch(fail('Could not delete journey'));
  },
  journeyAddTrip(journeyId, tripId) {
    return updateDoc(journeyRef(journeyId), { tripIds: arrayUnion(tripId), updated: serverTimestamp() }).catch(fail('Could not save journey'));
  },
  journeyRemoveTrip(journeyId, tripId) {
    return updateDoc(journeyRef(journeyId), { tripIds: arrayRemove(tripId), updated: serverTimestamp() }).catch(fail('Could not save journey'));
  },

  removeSighting(tripId, name) {
    return deleteDoc(sightRef(tripId, name)).catch(fail('Could not remove sighting'));
  }
};

window.BirdSync = BirdSync;
