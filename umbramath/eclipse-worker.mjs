import { nextLocalEclipses } from './local-eclipses.mjs';
self.onmessage = ({data}) => {
  try { self.postMessage({result: nextLocalEclipses(data.lat, data.lon, data.start)}); }
  catch (error) { self.postMessage({error: error.message}); }
};
