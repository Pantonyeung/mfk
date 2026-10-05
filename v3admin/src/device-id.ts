const DEVICE_STORAGE_KEY='mfk.admin.identity-device.v1';

export function v3AdminDeviceId(){
  try{
    const existing=String(globalThis.localStorage.getItem(DEVICE_STORAGE_KEY)||'').trim();
    if(/^[A-Za-z0-9._-]{8,160}$/.test(existing))return existing;
    const created='admin-'+crypto.randomUUID();
    globalThis.localStorage.setItem(DEVICE_STORAGE_KEY,created);
    return created;
  }catch{
    return 'admin-'+crypto.randomUUID();
  }
}
