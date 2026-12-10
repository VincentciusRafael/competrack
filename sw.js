/* Service worker minimal: dipakai untuk menampilkan notifikasi di perangkat mobile.
   Tidak menyimpan cache, jadi tidak mengubah cara aplikasi dimuat. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', e => {
  e.notification.close();

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const open = list.find(c => 'focus' in c);
      return open ? open.focus() : self.clients.openWindow('./index.html');
    })
  );
});
