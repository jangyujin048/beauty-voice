import React, { useEffect, useState } from "react";
import { BriefcaseBusiness, Users, Check } from "lucide-react";
import { getMyRole, saveMyRole } from "../../services/memberService";
import { useAuth } from "../../contexts/AuthContext";

export default function MyRole() {
 const {user}=useAuth();
 const [data,setData]=useState(null),[role,setRole]=useState(""),[duties,setDuties]=useState("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [reload,setReload]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);setData(null);setError("");setMessage("");
 getMyRole().then(d=>{if(live){setData(d);setRole(d.role_title||"");setDuties(d.responsibilities||"");}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
 return()=>{live=false;};},[user?.id,reload]);
 async function save(e){e.preventDefault();if(busy||!data)return;setBusy(true);setError("");setMessage("");
 try{const d=await saveMyRole(role,duties,data.updated_at);setData(d);setRole(d.role_title||"");setDuties(d.responsibilities||"");setMessage("저장되었습니다. BC 라운지 조직도에 반영됩니다.");}
 catch(e){setError(e.message||"저장하지 못했습니다.");}finally{setBusy(false);}}
 return <section className="card my-role-card" aria-label="내 담당 역할과 업무">
 <header className="my-role-header">
 <span className="my-role-icon"><BriefcaseBusiness size={22} aria-hidden="true" /></span>
 <div><h3>내 담당 역할 · 업무</h3><p>동료들이 나의 역할을 알 수 있도록 소개해주세요.</p></div>
 <span className="my-role-badge"><Users size={14} aria-hidden="true" />구성원 공개</span>
 </header>
 <p className="my-role-notice">저장한 내용은 BC 라운지 조직도에 표시됩니다.</p>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {loading?<p>불러오는 중...</p>:<>
 {data&&<form onSubmit={save}>
 <label><span className="my-role-label">담당 역할 <small>{role.length}/80</small></span><input value={role} onChange={e=>setRole(e.target.value)} maxLength={80} disabled={busy} placeholder="예: 교육 담당 · 조직문화 담당"/></label>
 <label><span className="my-role-label">담당 업무 <small>{duties.length}/500</small></span><textarea value={duties} onChange={e=>setDuties(e.target.value)} maxLength={500} rows={6} disabled={busy} placeholder="담당하고 있는 업무를 소개해주세요"/></label>
 <div className="my-role-footer"><p>소속·기수·레벨·매장 리더 변경은<br />운영진에게 요청해주세요.</p><button type="submit" className="my-role-save" disabled={busy}><Check size={17} aria-hidden="true" />{busy?"저장 중...":"변경사항 저장"}</button></div>
 </form>}
 {error&&<button type="button" className="soft" disabled={busy} onClick={()=>{if(!data||window.confirm("작성 중인 내용을 버리고 다시 불러올까요?"))setReload(n=>n+1);}}>다시 불러오기</button>}
 </>}
 </section>;
}
