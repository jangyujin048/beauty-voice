import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Users, ImagePlus, Heart, ArrowLeft, RefreshCw } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import supabase from "../../api/supabase";
import {
  LOUNGE_BUCKET,
  loungeRpc,
  saveProfile,
  removeLoungePhoto,
} from "../../services/loungeService";
import "./lounge.css";

function Photo({ path, name }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true,
      objectUrl;
    setUrl(null);
    if (path)
      supabase.storage
        .from(LOUNGE_BUCKET)
        .download(path)
        .then(({ data, error }) => {
          if (alive && !error && data) {
            objectUrl = URL.createObjectURL(data);
            setUrl(objectUrl);
          }
        })
        .catch(() => {});
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);
  return url ? (
    <img className="bcl-avatar" src={url} alt={`${name || "내"} 소개 사진`} />
  ) : (
    <div className="bcl-avatar bcl-initial" aria-label="소개 사진 없음">
      {name?.slice(0, 1) || "BC"}
    </div>
  );
}
function Badges({ person }) {
  return (
    <div className="bcl-badges">
      {person.cohort > 0 && <span>{person.cohort}기</span>}
      {person.level > 0 && <span>Lv{person.level}</span>}
    </div>
  );
}
function Editor({ me, onSaved, onCancel }) {
  const [draft, setDraft] = useState({ ...me }),
    [file, setFile] = useState(null),
    [preview, setPreview] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const change = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await saveProfile(draft, file);
      if (me.avatar_path && me.avatar_path !== result.avatar_path)
        await removeLoungePhoto(me.avatar_path);
      onSaved(result);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bcl-panel bcl-editor" onSubmit={submit}>
      <h2>내 소개 {me.updated_at ? "수정" : "작성"}</h2>
      <p>
        이름·소속·기수·레벨은 운영진이 등록한 정보예요. 변경이 필요하면
        운영진에게 알려주세요.
      </p>
      <p>
        이름·소속·기수·레벨·담당 역할은 조직도에 자동 표시됩니다. 아래 사진과
        개인 소개는 공개 여부를 선택할 수 있어요.
      </p>
      <strong>
        {me.name || "이름 미등록"} · {me.store_name}
      </strong>
      <Badges person={me} />
      {!me.name && (
        <p className="bcl-notice">
          소개를 공개하려면 운영진에게 이름 등록을 요청해주세요.
        </p>
      )}
      <fieldset disabled={busy}>
        <legend className="bcl-sr">소개 정보</legend>
        <div className="bcl-photo-editor">
          {preview ? (
            <img
              className="bcl-avatar"
              src={preview}
              alt="선택한 사진 미리보기"
            />
          ) : (
            <Photo path={draft.avatar_path} name={me.name} />
          )}
          <div>
            <label className="bcl-file">
              <ImagePlus size={18} /> 사진 선택
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (
                    !["image/jpeg", "image/png", "image/webp"].includes(
                      f.type,
                    ) ||
                    f.size > 5242880
                  ) {
                    setError("JPG·PNG·WebP, 5MB 이하 사진을 선택해주세요.");
                    return;
                  }
                  setError("");
                  setFile(f);
                }}
              />
            </label>
            <small>선택 사항 · JPG, PNG, WebP · 최대 5MB</small>
            {(file || draft.avatar_path) && (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  change("avatar_path", null);
                }}
              >
                사진 빼기
              </button>
            )}
          </div>
        </div>
        <label>
          한 줄 소개 <span>{draft.intro.length}/120</span>
          <input
            maxLength={120}
            required={draft.published}
            value={draft.intro}
            onChange={(e) => change("intro", e.target.value)}
            placeholder="어떤 BC인지 소개해주세요"
          />
        </label>
        <label>
          관심 분야 <span>{draft.interests.length}/200</span>
          <input
            maxLength={200}
            value={draft.interests}
            onChange={(e) => change("interests", e.target.value)}
            placeholder="예: 퍼스널 컬러, 베이스 메이크업"
          />
        </label>
        <label>
          동료에게 한마디 <span>{draft.message.length}/600</span>
          <textarea
            rows={4}
            maxLength={600}
            value={draft.message}
            onChange={(e) => change("message", e.target.value)}
            placeholder="다른 매장 동료들에게 인사를 남겨주세요"
          />
        </label>
        <label className="bcl-consent">
          <input
            type="checkbox"
            checked={draft.published}
            disabled={!me.name && !draft.published}
            onChange={(e) => change("published", e.target.checked)}
          />
          <span>사진과 개인 소개를 등록된 구성원에게 공개합니다.</span>
        </label>
        <p>
          공개를 해제하고 저장하면 개인 소개와 내가 남긴 인사·댓글이 라운지에서
          숨겨집니다. 조직도의 이름·소속·담당 역할은 유지됩니다.
        </p>
        <div className="bcl-actions">
          <button type="button" onClick={onCancel}>
            취소
          </button>
          <button className="bcl-primary" type="submit">
            {busy
              ? "저장 중…"
              : draft.published
                ? "소개 공개하고 저장"
                : "비공개로 저장"}
          </button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="bcl-error">
          {error}
        </p>
      )}
    </form>
  );
}
function Detail({ person, me, isAdmin, onBack, onRefresh, onEdit }) {
  const [comments, setComments] = useState([]),
    [loading, setLoading] = useState(true),
    [text, setText] = useState(""),
    [editing, setEditing] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, []);
  async function load() {
    setLoading(true);
    try {
      const data = await loungeRpc("comments", { p_target: person.id });
      if (alive.current) setComments(data || []);
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      if (alive.current) setLoading(false);
    }
  }
  async function act(work) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    await act(async () => {
      await loungeRpc("comment_save", {
        p_target: person.id,
        p_content: text,
        p_id: editing?.id || null,
        p_version: editing?.updated_at || null,
      });
      setText("");
      setEditing(null);
      await load();
    });
  }
  return (
    <div className="bcl-panel bcl-detail">
      <button onClick={onBack}>
        <ArrowLeft size={16} /> 전체 구성원
      </button>
      <div className="bcl-person">
        <Photo path={person.avatar_path} name={person.name} />
        <div>
          <h2>{person.name}</h2>
          <p>{person.store_name}</p>
          <Badges person={person} />
        </div>
      </div>
      <h3>{person.intro}</h3>
      {person.interests && (
        <section>
          <h4>관심 분야</h4>
          <p>{person.interests}</p>
        </section>
      )}
      {person.message && (
        <section>
          <h4>동료에게 한마디</h4>
          <p className="bcl-pre">{person.message}</p>
        </section>
      )}
      <div className="bcl-actions">
        {person.mine ? (
          <button onClick={onEdit}>내 소개 수정</button>
        ) : (
          <button
            disabled={busy || !me.published}
            aria-pressed={person.welcomed}
            onClick={() =>
              act(async () => {
                await loungeRpc("welcome", { p_target: person.id });
                await onRefresh();
              })
            }
          >
            <Heart size={17} fill={person.welcomed ? "currentColor" : "none"} />{" "}
            {person.welcomed ? "환영했어요" : "환영해요"} ·{" "}
            {person.welcome_count}
          </button>
        )}
        {isAdmin && !person.mine && (
          <button
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "이 소개를 비공개로 전환할까요? 작성자는 다시 공개할 수 있습니다.",
                )
              )
                act(async () => {
                  await loungeRpc("hide", { p_target: person.id });
                  await onRefresh();
                  onBack();
                });
            }}
          >
            소개 숨기기
          </button>
        )}
      </div>
      <section className="bcl-comments">
        <h3>동료들의 인사</h3>
        <p>
          이름과 소속이 함께 표시되는 공간이에요. 최근 댓글 100개를
          보여드립니다.
        </p>
        {loading ? (
          <p role="status">인사를 불러오는 중…</p>
        ) : comments.length === 0 ? (
          <p>첫 인사를 남겨보세요.</p>
        ) : (
          comments.map((c) => (
            <article key={c.id}>
              <strong>{c.name}</strong>{" "}
              <small>
                {c.store_name} ·{" "}
                {new Date(c.created_at).toLocaleDateString("ko-KR")}
              </small>
              <p className="bcl-pre">{c.content}</p>
              <div className="bcl-actions">
                {c.mine && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      setEditing(c);
                      setText(c.content);
                    }}
                  >
                    수정
                  </button>
                )}
                {(c.mine || isAdmin) && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("댓글을 삭제할까요?"))
                        act(async () => {
                          await loungeRpc("comment_delete", { p_id: c.id });
                          if (editing?.id === c.id) {
                            setEditing(null);
                            setText("");
                          }
                          await load();
                        });
                    }}
                  >
                    삭제
                  </button>
                )}
              </div>
            </article>
          ))
        )}
        {me.published ? (
          <form onSubmit={submit}>
            <label htmlFor="bcl-comment">
              {editing ? "내 인사 수정" : `${me.name} 이름으로 인사하기`}
            </label>
            <textarea
              id="bcl-comment"
              placeholder="동료에게 인사를 남겨주세요 😊"
              required
              maxLength={500}
              rows={3}
              value={text}
              disabled={busy}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="bcl-actions">
              {editing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing(null);
                    setText("");
                  }}
                >
                  수정 취소
                </button>
              )}
              <button className="bcl-primary" disabled={busy || !text.trim()}>
                {busy ? "처리 중…" : editing ? "수정 저장" : "인사 남기기"}
              </button>
            </div>
          </form>
        ) : (
          <p className="bcl-notice">
            내 소개를 공개하면 환영과 댓글을 남길 수 있어요.{" "}
            <button onClick={onEdit}>내 소개 작성</button>
          </p>
        )}
      </section>
      {error && (
        <p role="alert" className="bcl-error">
          {error}{" "}
          <button disabled={busy} onClick={load}>
            다시 확인
          </button>
        </p>
      )}
    </div>
  );
}
// Presentation only: preserve the administrator-entered name in storage.
function organizationName(value) {
  const cleaned = (value || "").trim().replace(/^뷰티컨설턴트\s*[_＿]\s*/, "");
  const nickname = cleaned.match(/\s*[（(]([A-Za-z][A-Za-z .'-]*)[)）]\s*$/);
  const name = (nickname ? cleaned.slice(0, nickname.index) : cleaned).trim().replace(/님$/, "").trim();
  return { name: name || "이름 미등록", nickname: nickname?.[1] || "", label: name ? `${name}님` : "이름 미등록" };
}
function OrganizationCard({ person: p, groupId, onSelect }) {
  const display = organizationName(p.name);
  const metadata = [display.nickname, p.level > 0 ? `Lv${p.level}` : "", p.cohort > 0 ? `${p.cohort}기` : ""].filter(Boolean);
  return <details className="bcl-org-card bcl-compact-card">
    <summary className="bcl-card-summary">
      <div className="bcl-compact-person"><Photo path={p.avatar_path} name={display.name}/><div className="bcl-compact-identity">
        <div className="bcl-name-row"><h4>{display.label}</h4>{groupId !== "operations" && p.is_store_leader && <span className="bcl-leader-badge">매장 리더</span>}</div>
        {metadata.length > 0 && <p className="bcl-compact-meta">{metadata.join(" · ")}</p>}
        {groupId === "operations" && p.store_id !== "operations" && <p className="bcl-compact-store">{p.store_name}</p>}
      </div></div>
      <div className="bcl-compact-role"><span>{p.role_title || "담당 역할 등록 예정"}</span><span className="bcl-card-chevron" aria-hidden="true">›</span></div>
    </summary>
    <div className="bcl-card-expanded"><h5>담당 업무</h5><p className="bcl-pre">{p.responsibilities || "담당 업무를 아직 등록하지 않았어요."}</p>{p.has_profile && <button type="button" onClick={()=>onSelect(p.id)}>개인 소개 · 인사 보기 →</button>}</div>
  </details>;
}
function Organization({ groups, loading, onSelect }) {
  const [query, setQuery] = useState("");
  const [store, setStore] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = groups
    .filter((g) => !store || g.id === store)
    .map((g) => ({
      ...g,
      shown: g.members.filter(
        (p) =>
          !term ||
          [p.name, p.role_title, p.responsibilities].some((value) =>
            (value || "").toLowerCase().includes(term),
          ),
      ),
    }));
  return (
    <section aria-label="매장별 조직도" className="bcl-organization">
      <div className="bcl-org-heading">
        <div>
          <h2>우리 매장, 우리 동료</h2>
          <p>누가 어떤 일을 맡고 있는지 한눈에 알아보세요. 매장 리더 우선 · 레벨 높은 순 · 기수 낮은 순 · 이름순으로 표시됩니다. 운영진 그룹은 리더 우선 정렬을 적용하지 않습니다.</p>
        </div>
        <span className="bcl-org-total">
          {new Set(groups.flatMap(g => g.members.map(member => member.id))).size}명의 BC
        </span>
      </div>
      <div className="bcl-org-filters">
        <label>
          이름·역할 검색
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="이름 또는 담당 업무로 찾기"
          />
        </label>
        <label>
          매장 선택
          <select value={store} onChange={(e) => setStore(e.target.value)}>
            <option value="">전체 매장</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loading ? (
        <p role="status">매장별 구성원을 불러오는 중…</p>
      ) : (
        filtered.map((group) => (
          <details
            key={group.id}
            className="bcl-org-store bcl-store-accordion"
            aria-label={group.name}
          >
            <summary className="bcl-store-node">
              <Users size={22} />
              <h3>{group.name}</h3>
              <span>{term ? `검색 ${group.shown.length}명 / 전체 ${group.members.length}명` : `${group.members.length}명`}</span>
              <ChevronDown className="bcl-store-chevron" size={20} aria-hidden="true" />
            </summary>
            <div className="bcl-store-content">
            {group.shown.length ? (
              <div className="bcl-org-branches" style={{"--bcl-org-cols": Math.min(group.shown.length, 3), "--bcl-org-tablet": Math.min(group.shown.length, 2)}}>
                {group.shown.map(p => <OrganizationCard key={p.id} person={p} groupId={group.id} onSelect={onSelect}/>)}
              </div>
            ) : (
              <p className="bcl-org-empty">
                {group.members.length
                  ? "검색 조건에 맞는 구성원이 없어요."
                  : "등록된 구성원을 기다리고 있어요."}
              </p>
            )}
            </div>
          </details>
        ))
      )}
      {!loading && !groups.length && (
        <p className="bcl-panel">등록된 매장이 없습니다.</p>
      )}
      <p className="bcl-count">
        이용 중인 구성원이 자동 표시됩니다. 담당 역할 변경은 운영진에게
        알려주세요.
      </p>
    </section>
  );
}
export default function BCLounge() {
  const { canReplyOfficial } = useAuth();
  const [me, setMe] = useState(null),
    [people, setPeople] = useState([]),
    [groups, setGroups] = useState([]),
    [section, setSection] = useState("organization"),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [mode, setMode] = useState("list"),
    [selected, setSelected] = useState(null);
  const [query, setQuery] = useState(""),
    [store, setStore] = useState(""),
    [cohort, setCohort] = useState(""),
    [level, setLevel] = useState("");
  const alive = useRef(true),
    request = useRef(0);
  async function refresh() {
    const n = ++request.current;
    setLoading(true);
    setError("");
    try {
      const [mine, rows, organization] = await Promise.all([
        loungeRpc("me"),
        loungeRpc("directory"),
        loungeRpc("organization"),
      ]);
      if (alive.current && n === request.current) {
        if (!mine) throw new Error("구성원 등록 상태를 다시 확인해주세요.");
        setMe(mine);
        setPeople(rows || []);
        setGroups(organization || []);
      }
    } catch (e) {
      if (alive.current && n === request.current) setError(e.message);
    } finally {
      if (alive.current && n === request.current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    refresh();
    return () => {
      alive.current = false;
      request.current++;
    };
  }, []);
  const person = people.find((p) => p.id === selected);
  const filtered = people.filter(
    (p) =>
      (!query || p.name.toLowerCase().includes(query.trim().toLowerCase())) &&
      (!store || p.store_id === store) &&
      (!cohort || String(p.cohort) === cohort) &&
      (!level || String(p.level) === level),
  );
  return (
    <div className="bcl">
      <header className="bcl-header">
        <div>
          <span className="bcl-eyebrow">MEET OUR BC</span>
          <h1>
            <Users size={28} /> BC 라운지
          </h1>
          <p>매장은 달라도, 우리는 함께하는 BC</p>
        </div>
        <div className="bcl-actions">
          <button
            aria-label="라운지 새로고침"
            disabled={loading || mode === "edit"}
            onClick={refresh}
          >
            <RefreshCw size={18} />
          </button>
          {me && mode !== "edit" && (
            <button
              className="bcl-primary"
              onClick={() => {
                setMode("edit");
                setNotice("");
              }}
            >
              내 소개 {me.updated_at ? "수정" : "작성"}
            </button>
          )}
        </div>
      </header>
      <p className="bcl-notice">
        이 공간에서는 이름과 소속 매장이 표시됩니다. 기존 익명 Voice 활동은
        연결되지 않습니다.
      </p>
      {mode === "list" && (
        <nav className="bcl-section-nav" aria-label="라운지 메뉴">
          <button
            aria-pressed={section === "organization"}
            onClick={() => setSection("organization")}
          >
            <Users size={20} />
            <span>
              매장별 조직도<small>동료와 담당 역할</small>
            </span>
          </button>
          <button
            aria-pressed={section === "introductions"}
            onClick={() => setSection("introductions")}
          >
            <Heart size={20} />
            <span>
              BC 소개 · 인사<small>서로 알아가요</small>
            </span>
          </button>
        </nav>
      )}
      {notice && (
        <p role="status" className="bcl-success">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="bcl-error">
          {error}
        </p>
      )}
      {mode === "edit" && me ? (
        <Editor
          me={me}
          onCancel={() => setMode("list")}
          onSaved={(result) => {
            setMe(result);
            setMode("list");
            setSection("introductions");
            setNotice(
              result.published
                ? "내 소개가 공개됐어요. 동료들과 인사를 나눠보세요!"
                : "비공개로 저장했어요.",
            );
            refresh();
          }}
        />
      ) : mode === "detail" && person && me ? (
        <Detail
          key={person.id}
          person={person}
          me={me}
          isAdmin={canReplyOfficial}
          onBack={() => setMode("list")}
          onRefresh={refresh}
          onEdit={() => setMode("edit")}
        />
      ) : section === "organization" ? (
        <Organization
          groups={groups}
          loading={loading}
          onSelect={(id) => {
            if (!people.some((p) => p.id === id)) {
              setError("개인 소개가 변경됐어요. 새로고침 후 확인해주세요.");
              return;
            }
            setSelected(id);
            setMode("detail");
            setNotice("");
          }}
        />
      ) : (
        <>
          <div className="bcl-filters">
            <label>
              이름 검색
              <input
                type="search"
                placeholder="이름으로 찾기"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              소속
              <select value={store} onChange={(e) => setStore(e.target.value)}>
                <option value="">전체 매장</option>
                {[
                  ...new Map(
                    people.map((p) => [p.store_id, p.store_name]),
                  ).entries(),
                ].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              기수
              <select
                value={cohort}
                onChange={(e) => setCohort(e.target.value)}
              >
                <option value="">전체 기수</option>
                {[
                  ...new Set(
                    people.filter((p) => p.cohort > 0).map((p) => p.cohort),
                  ),
                ]
                  .sort((a, b) => a - b)
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}기
                    </option>
                  ))}
              </select>
            </label>
            <label>
              레벨
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">전체 레벨</option>
                {[1, 2, 3, 4, 5].map((l) => (
                  <option key={l} value={l}>
                    Lv{l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {loading ? (
            <p role="status">구성원 소개를 불러오는 중…</p>
          ) : (
            <>
              <p className="bcl-count">
                공개된 소개 {people.length}명 · 검색 결과 {filtered.length}명
              </p>
              <div className="bcl-grid">
                {filtered.map((p) => (
                  <article className="bcl-card" key={p.id}>
                    <Photo path={p.avatar_path} name={p.name} />
                    {p.first_published_at &&
                      Date.now() - new Date(p.first_published_at).getTime() <
                        30 * 86400000 && (
                        <span className="bcl-new">새로운 소개</span>
                      )}
                    <h2>
                      {p.name}
                      {p.mine && <small> 나</small>}
                    </h2>
                    <p className="bcl-store">{p.store_name}</p>
                    <Badges person={p} />
                    <p className="bcl-intro">{p.intro}</p>
                    <button
                      onClick={() => {
                        setSelected(p.id);
                        setMode("detail");
                        setNotice("");
                      }}
                    >
                      소개 보기 <span>♡ {p.welcome_count}</span>
                    </button>
                  </article>
                ))}
              </div>
              {!filtered.length && (
                <div className="bcl-panel bcl-empty">
                  <Users size={32} />
                  <h2>
                    {people.length
                      ? "조건에 맞는 소개가 없어요"
                      : "첫 번째 BC 소개를 기다리고 있어요"}
                  </h2>
                  <p>
                    {people.length
                      ? "검색어나 필터를 바꿔보세요."
                      : "내 소개를 공개하고 다른 매장 동료들과 인사해보세요."}
                  </p>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
