import supabase from "../api/supabase";

const MEMBER_FIELDS =
  "id,email,store_id,is_active,created_at,updated_at,full_name,cohort,level,role_title,responsibilities,is_store_leader";

function memberError(error) {
  if (["42703", "PGRST204"].includes(error?.code))
    return new Error("구성원 정보 확장 SQL을 먼저 적용해주세요.");
  if (error?.code === "23505")
    return new Error(
      "이미 등록된 이메일입니다. 목록에서 해당 구성원을 수정하거나 이용을 재개해주세요.",
    );
  if (error?.code === "42501")
    return new Error("등록된 운영진만 구성원을 관리할 수 있습니다.");
  if (error?.code === "PGRST116")
    return new Error(
      "구성원 정보가 변경되었습니다. 새로고침 후 다시 시도해주세요.",
    );
  return error;
}

export async function getStores({ includeOperations = false } = {}) {
  const { data, error } = await supabase
    .from("beauty_voice_stores")
    .select("id,name,sort_order")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []).filter(
    (store) => includeOperations || store.id !== "operations",
  );
}

export async function getMembers() {
  const { data, error } = await supabase
    .from("beauty_voice_members")
    .select(MEMBER_FIELDS)
    .order("created_at", { ascending: false });
  if (error) throw memberError(error);
  return data ?? [];
}

export async function getMyMissionMembership() {
  const { data, error } = await supabase.rpc("beauty_voice_my_membership");
  if (error) throw error;
  return data?.[0] ?? null;
}

// null = 미등록, 0 = 해당 없음. Names are entered by administrators, never Google metadata.
function profilePayload({
  fullName,
  cohort,
  level,
  roleTitle,
  responsibilities,
  isStoreLeader,
}) {
  const payload = {};
  if (fullName !== undefined) {
    const name = fullName?.trim() || null;
    if (name && name.length > 80)
      throw new Error("이름은 80자 이하로 입력해주세요.");
    payload.full_name = name;
  }
  for (const [key, value, max] of [
    ["cohort", cohort, 999],
    ["level", level, 5],
  ]) {
    if (value === undefined) continue;
    if (value === null || value === "") {
      payload[key] = null;
      continue;
    }
    if (
      !/^\d+$/.test(String(value)) ||
      !Number.isInteger(Number(value)) ||
      Number(value) > max
    ) {
      throw new Error(
        key === "level"
          ? "레벨은 Lv1~Lv5 중 선택해주세요."
          : "기수는 1~999 사이의 정수로 입력해주세요.",
      );
    }
    payload[key] = Number(value);
  }
  for (const [key, value, max] of [
    ["role_title", roleTitle, 80],
    ["responsibilities", responsibilities, 500],
  ]) {
    if (value === undefined) continue;
    const text = value?.trim() || null;
    if (text && text.length > max)
      throw new Error(
        "담당 역할은 80자, 담당 업무는 500자 이하로 입력해주세요.",
      );
    payload[key] = text;
  }
  if (isStoreLeader !== undefined) {
    if (typeof isStoreLeader !== "boolean") throw new Error("매장 리더 표시 여부를 확인해주세요.");
    payload.is_store_leader = isStoreLeader;
  }
  return payload;
}

export async function createMember({
  email,
  storeId,
  fullName,
  cohort,
  level,
  roleTitle,
  responsibilities,
  isStoreLeader,
}) {
  const normalizedEmail = email?.trim().toLowerCase();
  if (
    !normalizedEmail ||
    normalizedEmail.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new Error("로그인에 사용할 올바른 Google 이메일을 입력해주세요.");
  }
  if (!storeId) throw new Error("소속을 선택해주세요.");
  const { data, error } = await supabase
    .from("beauty_voice_members")
    .insert({
      email: normalizedEmail,
      store_id: storeId,
      is_active: true,
      ...profilePayload({
        fullName,
        cohort,
        level,
        roleTitle,
        responsibilities,
  isStoreLeader,
      }),
    })
    .select(MEMBER_FIELDS)
    .single();
  if (error) throw memberError(error);
  return data;
}

export async function updateMember(
  member,
  { storeId, isActive, fullName, cohort, level, roleTitle, responsibilities, isStoreLeader },
) {
  if (!member?.id || !member.updated_at)
    throw new Error("수정할 구성원을 다시 선택해주세요.");
  if (!storeId || typeof isActive !== "boolean")
    throw new Error("소속과 이용 상태를 확인해주세요.");
  const { data, error } = await supabase
    .from("beauty_voice_members")
    .update({
      store_id: storeId,
      is_active: isActive,
      ...profilePayload({
        fullName,
        cohort,
        level,
        roleTitle,
        responsibilities,
  isStoreLeader,
      }),
    })
    .eq("id", member.id)
    .eq("updated_at", member.updated_at)
    .select(MEMBER_FIELDS)
    .single();
  if (error) throw memberError(error);
  return data;
}

export async function deleteMember(member) {
  if (!member?.id) {
    throw new Error("삭제할 구성원을 다시 선택해주세요.");
  }

  const { error } = await supabase
    .from("beauty_voice_members")
    .delete()
    .eq("id", member.id);

  if (error) throw memberError(error);

  return member.id;
}

export async function getAdminDirectory() {
  const {data,error}=await supabase.rpc("bv_admin_directory");
  if(error) throw new Error(["PGRST202","42883"].includes(error.code) ? "운영진 권한 관리 SQL을 먼저 적용해주세요." : error.message);
  return data;
}
export async function setMemberAdmin(memberId, enabled) {
  const {error}=await supabase.rpc("bv_set_admin",{p_member_id:memberId,p_enabled:enabled});
  if(error) throw error;
}

export async function getMyRole() {
  const {data,error}=await supabase.rpc("bv_my_role");
  if(error) throw new Error(["PGRST202","42883"].includes(error.code) ? "담당 업무 설정을 준비 중입니다. 운영진에게 문의해주세요." : error.message);
  return data;
}
export async function saveMyRole(roleTitle,responsibilities,updatedAt) {
  const {data,error}=await supabase.rpc("bv_save_my_role",{p_role_title:roleTitle,p_responsibilities:responsibilities,p_updated_at:updatedAt});
  if(error) throw error;
  return data;
}
