/*
 * EDITOR AI: telefonda "ilova sifatida o'rnatish" uchun minimal service worker.
 * Hech narsani keshlamaydi va so'rovlarni o'zgartirmaydi: har bir so'rov odatdagidek serverga boradi.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {
  // Bo'sh: brauzer so'rovni o'zi bajaradi (keshsiz)
});
