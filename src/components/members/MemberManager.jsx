import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RefreshCw, Users } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import {
  getAdminDirectory,
  setMemberAdmin,
  createMember,
  deleteMember,
  getMembers,
  getStores,
  updateMember,
} from "../../services/memberService";

import "./member-management.css";

export default function MemberManager() {
  const { user, canReplyOfficial } = useAuth();
  const [adminDirectory, setAdminDirectory] = useState(null);
  const [members, setMembers] = useState([]);
  const [stores, setStores] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [storeId, setStoreId] = useState("");
  const [fullName, setFullName] = useState("");
  const [cohort, setCohort] = useState("");
  const [level, setLevel] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [responsibilities, setResponsibilities] = useState("");
  const [isStoreLeader, setIsStoreLeader] = useState(false);
  const [cohortFilter, setCohortFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const formRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const [keyword, setKeyword] = useState("");
  const [storeFilter, setStoreFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const requestId = useRef(0);
  const actionInFlight = useRef(false);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    if (!canReplyOfficial) {
      setMembers([]);
      setStores([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const [nextMembers, nextStores, nextDirectory] = await Promise.all([
        getMembers(),
        getStores({ includeOperations: true }),
        getAdminDirectory(),
      ]);
      if (request !== requestId.current) return;
      setMembers(nextMembers);
      setAdminDirectory(nextDirectory);
      setStores(nextStores);
    } catch (cause) {
      if (request !== requestId.current) return;
      setMembers([]);
      setError(
        cause?.message ||
          "구성원 목록을 불러오지 못했습니다. 운영진 권한과 연결 상태를 확인해주세요.",
      );
    } finally {
      if (request === requestId.current) setIsLoading(false);
    }
  }, [canReplyOfficial, user?.id]);

  useEffect(() => {
    load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  const filtered = useMemo(
    () =>
      members.filter(
        (member) =>
          [member.email, member.full_name || ""].some((value) =>
            value.toLowerCase().includes(keyword.trim().toLowerCase()),
          ) &&
          (!cohortFilter ||
            (cohortFilter === "unknown"
              ? member.cohort == null
              : String(member.cohort) === cohortFilter)) &&
          (!levelFilter ||
            (levelFilter === "unknown"
              ? member.level == null
              : String(member.level) === levelFilter)) &&
          (!storeFilter || member.store_id === storeFilter) &&
          (statusFilter === "all" ||
            member.is_active === (statusFilter === "active")),
      ),
    [members, keyword, storeFilter, statusFilter, cohortFilter, levelFilter],
  );

  const resetForm = () => {
    setEditing(null);
    setEmail("");
    setStoreId("");
    setFullName("");
    setCohort("");
    setLevel("");
    setRoleTitle("");
    setResponsibilities("");
    setIsStoreLeader(false);
  };
  const save = async (event) => {
    event.preventDefault();
    if (actionInFlight.current || !canReplyOfficial) return;
    actionInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = editing
        ? await updateMember(editing, {
            storeId,
            isActive: editing.is_active,
            fullName,
            cohort,
            level,
            roleTitle,
            responsibilities,
            isStoreLeader,
          })
        : await createMember({
            email,
            storeId,
            fullName,
            cohort,
            level,
            roleTitle,
            responsibilities,
            isStoreLeader,
          });
      setMembers((previous) =>
        editing
          ? previous.map((member) => (member.id === saved.id ? saved : member))
          : [saved, ...previous],
      );
      setMessage(
        editing
          ? "구성원 정보가 수정되었습니다."
          : "구성원이 등록되었습니다. 해당 Google 계정으로 로그인하면 사이트를 이용할 수 있습니다.",
      );
      resetForm();
    } catch (cause) {
      setError(cause?.message || "저장하지 못했습니다. 다시 시도해주세요.");
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  };

  const changeAdmin = async (member, enabled) => {
    if(actionInFlight.current || !adminDirectory?.can_manage) return;
    if(!window.confirm(`${member.full_name || member.email}님의 운영진 권한을 ${enabled ? "부여" : "회수"}할까요?\n소속 매장과 일반 구성원 이용 자격은 유지됩니다.`)) return;
    actionInFlight.current=true; setBusy(true);setError("");setMessage("");
    try {
      await setMemberAdmin(member.id,enabled);
      await load();
      setMessage(enabled ? "운영진 권한이 부여되었습니다." : "운영진 권한이 회수되었습니다.");
    } catch(cause) {setError(cause.message || "권한을 변경하지 못했습니다.");}
    finally {actionInFlight.current=false;setBusy(false);}
  };

  const toggleActive = async (member) => {
    if (actionInFlight.current || !canReplyOfficial) return;
    actionInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await updateMember(member, {
        storeId: member.store_id,
        isActive: !member.is_active,
      });
      setMembers((previous) =>
        previous.map((item) => (item.id === saved.id ? saved : item)),
      );
      if (editing?.id === saved.id) resetForm();
      setMessage(
        saved.is_active
          ? "사이트 이용이 재개되었습니다."
          : "사이트 이용이 중지되었습니다. 기존 참여 기록은 보존됩니다.",
      );
    } catch (cause) {
      setError(cause?.message || "이용 상태를 변경하지 못했습니다.");
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  };
  const removeMember = async (member) => {
    if (actionInFlight.current || !canReplyOfficial) return;

    const isSelf = member.email.toLowerCase() === user?.email?.toLowerCase();

    if (isSelf) {
      alert("본인 계정은 삭제할 수 없습니다.");
      return;
    }

    const confirmed = window.confirm(
      `${member.email}\n\n이 구성원을 삭제하시겠습니까?\n삭제 후 해당 계정은 사이트를 이용할 수 없습니다.\n기존 게시글과 참여 기록은 유지됩니다.\n라운지 소개와 환영·댓글은 삭제됩니다.`,
    );

    if (!confirmed) return;

    actionInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await deleteMember(member);

      setMembers((previous) =>
        previous.filter((item) => item.id !== member.id),
      );

      if (editing?.id === member.id) {
        resetForm();
      }

      setMessage("구성원이 삭제되었습니다.");
    } catch (cause) {
      setError(cause?.message || "구성원을 삭제하지 못했습니다.");
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  };

  if (!canReplyOfficial)
    return (
      <div className="empty">
        등록된 운영진 계정으로 로그인하면 구성원을 관리할 수 있습니다.
      </div>
    );

  return (
    <section className="member-management" aria-label="구성원 관리">
      <div className="member-heading">
        <div>
          <h3>
            <Users size={20} /> 구성원 관리
          </h3>
          <p className="sub">
            이름·로그인 이메일·소속·기수·레벨·담당 역할을 등록하고 관리합니다.
          </p>
        </div>
        <button
          type="button"
          className="soft"
          onClick={load}
          disabled={isLoading || busy}
        >
          <RefreshCw size={16} /> 새로고침
        </button>
      </div>
      <p className="sub">
        운영진도 활성 구성원으로 등록되어야 사이트를 이용할 수 있습니다. 이용
        중지 시 사이트 접근이 제한되며 기존 기록은 남습니다. ‘운영진’ 소속은
        기존 운영진 계정에만 지정할 수 있고, 새 운영진 권한을 부여하지 않습니다. 권한 지정·회수는 총괄 관리자만 할 수 있습니다. 이용 중지는 기존 권한을 보존하므로 영구 회수하려면 권한 회수도 진행해주세요.
      </p>
      {error && (
        <p role="alert" className="member-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="member-success">
          {message}
        </p>
      )}
      <p className="sub">
        이용 중인 구성원의 이름·소속·기수·레벨·담당 역할은 BC 라운지 조직도에
        자동 표시됩니다. 사진과 개인 소개는 본인이 공개한 내용만 표시하며, 기존
        익명 글과 댓글에는 연결되지 않습니다.
      </p>
      <form ref={formRef} className="card member-form" onSubmit={save}>
        <label>
          이름
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="이름 입력 (미입력 시 미등록)"
            maxLength={80}
            disabled={busy}
            autoComplete="off"
          />
        </label>
        <label>
          Google 로그인 이메일
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="example@gmail.com"
            required
            maxLength={320}
            disabled={busy || Boolean(editing)}
            autoComplete="off"
          />
        </label>
        <label>
          소속
          <select
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
            required
            disabled={busy || isLoading}
          >
            <option value="">소속을 선택해주세요</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          기수
          <select
            value={cohort === "" || cohort === "0" ? cohort : "number"}
            onChange={(event) =>
              setCohort(
                event.target.value === "number" ? "1" : event.target.value,
              )
            }
            disabled={busy}
          >
            <option value="">미등록</option>
            <option value="0">해당 없음</option>
            <option value="number">기수 입력</option>
          </select>
          {cohort !== "" && cohort !== "0" && (
            <input
              aria-label="기수 번호"
              type="number"
              min="1"
              max="999"
              step="1"
              required
              value={cohort === "entry" ? "" : cohort}
              onChange={(event) => setCohort(event.target.value || "entry")}
              disabled={busy}
            />
          )}
        </label>
        <label>
          레벨
          <select
            value={level}
            onChange={(event) => setLevel(event.target.value)}
            disabled={busy}
          >
            <option value="">미등록</option>
            <option value="0">해당 없음</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                Lv{n}
              </option>
            ))}
          </select>
        </label>
        <label>
          담당 역할 (R&amp;R)
          <input
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            maxLength={80}
            disabled={busy}
            placeholder="예: 교육 담당 · 조직문화 담당"
          />
        </label>
        <label className="member-leader-toggle"><input type="checkbox" checked={isStoreLeader} onChange={e=>setIsStoreLeader(e.target.checked)} disabled={busy}/><span>매장 리더<small>매장 조직도에 우선 표시됩니다. 운영진 권한과는 별개입니다.</small></span></label>
        <label className="member-rr-field">
          담당 업무
          <textarea
            value={responsibilities}
            onChange={(e) => setResponsibilities(e.target.value)}
            maxLength={500}
            rows={3}
            disabled={busy}
            placeholder="어떤 일을 담당하는지 작성해주세요 (최대 500자)"
          />
        </label>
        <div className="member-actions">
          <button
            type="submit"
            className="soft"
            disabled={busy || isLoading || !storeId || !email.trim()}
          >
            {busy ? "저장 중..." : editing ? "정보 수정 저장" : "구성원 등록"}
          </button>
          {editing && (
            <button
              type="button"
              className="soft"
              onClick={resetForm}
              disabled={busy}
            >
              취소
            </button>
          )}
        </div>
      </form>
      <div className="member-filters">
        <label>
          이름·이메일 검색
          <input
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="이름 또는 이메일로 검색"
          />
        </label>
        <label>
          소속 필터
          <select
            value={storeFilter}
            onChange={(event) => setStoreFilter(event.target.value)}
          >
            <option value="">전체 소속</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          기수 필터
          <select
            value={cohortFilter}
            onChange={(event) => setCohortFilter(event.target.value)}
          >
            <option value="">전체 기수</option>
            <option value="unknown">미등록</option>
            <option value="0">해당 없음</option>
            {[...new Set(members.map((m) => m.cohort).filter((n) => n > 0))]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n}기
                </option>
              ))}
          </select>
        </label>
        <label>
          레벨 필터
          <select
            value={levelFilter}
            onChange={(event) => setLevelFilter(event.target.value)}
          >
            <option value="">전체 레벨</option>
            <option value="unknown">미등록</option>
            <option value="0">해당 없음</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                Lv{n}
              </option>
            ))}
          </select>
        </label>
        <label>
          이용 상태
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="active">이용 중</option>
            <option value="paused">이용 중지</option>
            <option value="all">전체</option>
          </select>
        </label>
      </div>
      <p className="sub">
        검색 결과 {filtered.length}명 · 전체 {members.length}명
      </p>
      {isLoading ? (
        <div className="empty">구성원을 불러오는 중...</div>
      ) : filtered.length === 0 ? (
        <div className="empty">조건에 맞는 구성원이 없습니다.</div>
      ) : (
        <div className="member-list">
          {filtered.map((member) => {
            const permission = adminDirectory?.roles?.find(r=>r.email===member.email)?.role || "member";
            return (
            <article className="card member-row" key={member.id}>
              <div>
                <div className="member-identity">
                  <strong>{member.full_name || "이름 미등록"}</strong>
                  <span className="member-badge">
                    {member.cohort == null
                      ? "기수 미등록"
                      : member.cohort === 0
                        ? "기수 해당 없음"
                        : `${member.cohort}기`}
                  </span>
                  <span className="member-badge">
                    {member.level == null
                      ? "레벨 미등록"
                      : member.level === 0
                        ? "레벨 해당 없음"
                        : `Lv${member.level}`}
                  </span>
                </div>
                <span className="member-badge">{permission === "owner" ? "총괄 관리자" : permission === "admin" ? "운영진" : "일반 구성원"}</span>
                {member.is_store_leader && <span className="member-badge">매장 리더</span>}
                <span className="member-role">
                  {member.role_title || "담당 역할 미등록"}
                </span>
                <span className="member-email">{member.email}</span>
                <span>
                  {stores.find((store) => store.id === member.store_id)?.name ||
                    "소속 확인 필요"}
                </span>
                <span
                  className={`member-status${member.is_active ? "" : " paused"}`}
                >
                  {member.is_active ? "이용 중" : "이용 중지"}
                </span>
              </div>
              <div className="member-actions">
                {adminDirectory?.can_manage && permission !== "owner" && (
                  <button type="button" className="soft" disabled={busy || (!member.is_active && permission === "member")} onClick={()=>changeAdmin(member,permission !== "admin")}>
                    {permission === "admin" ? "권한 회수" : "운영진 지정"}
                  </button>
                )}
                <button
                  type="button"
                  className="soft"
                  disabled={busy}
                  onClick={() => {
                    setEditing(member);
                    setEmail(member.email);
                    setStoreId(member.store_id);
                    setFullName(member.full_name || "");
                    setCohort(
                      member.cohort == null ? "" : String(member.cohort),
                    );
                    setLevel(member.level == null ? "" : String(member.level));
                    setRoleTitle(member.role_title || "");
                    setResponsibilities(member.responsibilities || "");
                    setIsStoreLeader(Boolean(member.is_store_leader));
                    formRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                    formRef.current
                      ?.querySelector("input")
                      ?.focus({ preventScroll: true });
                    setMessage("");
                    setError("");
                  }}
                >
                  정보 수정
                </button>
                <button
                  type="button"
                  className="soft"
                  disabled={
                    busy || permission === "owner" ||
                    member.email.toLowerCase() === user?.email?.toLowerCase()
                  }
                  title={
                    member.email.toLowerCase() === user?.email?.toLowerCase()
                      ? "본인 계정은 이용 중지할 수 없습니다."
                      : undefined
                  }
                  onClick={() => toggleActive(member)}
                >
                  {member.is_active ? "이용 중지" : "이용 재개"}
                </button>
                <button
                  type="button"
                  className="member-delete-button"
                  disabled={
                    busy || permission === "owner" ||
                    member.email.toLowerCase() === user?.email?.toLowerCase()
                  }
                  onClick={() => removeMember(member)}
                >
                  삭제
                </button>
              </div>
            </article>
          );})}
        </div>
      )}
    </section>
  );
}
