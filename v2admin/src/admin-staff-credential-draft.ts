import {createStaffPinVerifier,type StaffPinVerifier} from '../../contracts/staff-auth-v1.ts';

export interface AdminStaffDraft{
  readonly id:string;
  readonly loginId:string;
  readonly name:string;
  readonly role:'STAFF'|'MANAGER'|'OWNER'|'VIEWER';
  readonly pin:string;
  readonly pinVerifier?:StaffPinVerifier;
  readonly scope:'STORE'|'MULTI_STORE'|'REPORT_ONLY';
  readonly adminLogin:boolean;
  readonly active:boolean;
  readonly permissions:readonly string[];
}

export interface ExtractedAdminStaffCredentials{
  readonly rows:readonly AdminStaffDraft[];
  readonly pendingPins:Readonly<Record<string,string>>;
}

function withoutRawPin(row:AdminStaffDraft,pinVerifier=row.pinVerifier):AdminStaffDraft{
  const {pin:_pin,pinVerifier:_pinVerifier,...safe}=row;
  return Object.freeze({
    ...safe,
    pin:'',
    ...(pinVerifier?{pinVerifier:Object.freeze({...pinVerifier})}:{}),
    permissions:Object.freeze([...row.permissions]),
  });
}

export function extractStoredAdminStaffCredentials(rows:readonly AdminStaffDraft[]):ExtractedAdminStaffCredentials{
  const pendingPins:Record<string,string>={};
  const safeRows=rows.map(row=>{
    const pin=String(row.pin??'').replace(/\D/g,'');
    if(pin)pendingPins[row.id]=pin;
    return withoutRawPin(row);
  });
  return Object.freeze({rows:Object.freeze(safeRows),pendingPins:Object.freeze(pendingPins)});
}

export async function sealAdminStaffDrafts(
  rows:readonly AdminStaffDraft[],
  pendingPins:Readonly<Record<string,string>>,
):Promise<readonly AdminStaffDraft[]>{
  const sealed:AdminStaffDraft[]=[];
  for(const row of rows){
    const pin=String(pendingPins[row.id]??'').replace(/\D/g,'');
    if(pin&&pin.length<4)throw new Error('STAFF_PIN_LENGTH_INVALID');
    if(pin.length>8)throw new Error('STAFF_PIN_LENGTH_INVALID');
    const verifier=pin?await createStaffPinVerifier(pin):row.pinVerifier;
    sealed.push(withoutRawPin(row,verifier));
  }
  return Object.freeze(sealed);
}
