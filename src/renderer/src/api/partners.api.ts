import type {
  ChangePartnerStatusDto,
  CreatePartnerDto,
  IssuedPartnerCredential,
  IssuePartnerCredentialDto,
  LockPartnerConnectionDto,
  Partner,
  PartnerActivityPage,
  PartnerActivityQuery,
  PartnerConnectionInfo,
  PartnerCredential,
  PartnerCredentialList,
  PartnerListPage,
  PartnerListQuery,
  PartnerTransactionPage,
  PartnerTransactionQuery,
  RevokePartnerCredentialDto,
  RotatePartnerCredentialDto,
  UnlockPartnerConnectionDto,
  UpdatePartnerDto,
  UpdatePartnerSecurityDto
} from "@shared/types";
import { api } from "./client";

export const PARTNERS_URL = "/api/pos/partners";

/** Bỏ tham số rỗng để backend dùng mặc định (vd. `keyword=""` không lọc). */
const toParams = (query: object) =>
  Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );

const credentialsUrl = (partnerId: number) => `${PARTNERS_URL}/${partnerId}/credentials`;

export interface PartnerCredentialTarget {
  partnerId: number;
  credentialId: number;
}

/**
 * API quản trị đại lý (quyền `partners` / `partner_credentials`, backend kiểm tra lại từng route).
 * `issueCredential` / `rotateCredential` trả `secretKey` MỘT LẦN: chỉ chuyển thẳng cho modal hiển thị, không
 * log, không lưu cache/storage (xem `hooks/partners/usePartnerMutations.ts`).
 */
export const partnersApi = {
  getPage: async (query: PartnerListQuery): Promise<PartnerListPage> => {
    const res = await api.get<PartnerListPage>(PARTNERS_URL, { params: toParams(query) });
    return res.data;
  },
  getConnectionInfo: async (): Promise<PartnerConnectionInfo> => {
    const res = await api.get<PartnerConnectionInfo>(`${PARTNERS_URL}/connection-info`);
    return res.data;
  },
  getById: async (id: number): Promise<Partner> => {
    const res = await api.get<Partner>(`${PARTNERS_URL}/${id}`);
    return res.data;
  },
  create: async (dto: CreatePartnerDto): Promise<Partner> => {
    const res = await api.post<Partner>(PARTNERS_URL, dto);
    return res.data;
  },
  update: async ({ id, dto }: { id: number; dto: UpdatePartnerDto }): Promise<Partner> => {
    const res = await api.put<Partner>(`${PARTNERS_URL}/${id}`, dto);
    return res.data;
  },
  changeStatus: async ({
    id,
    dto
  }: {
    id: number;
    dto: ChangePartnerStatusDto;
  }): Promise<Partner> => {
    const res = await api.patch<Partner>(`${PARTNERS_URL}/${id}/status`, dto);
    return res.data;
  },
  getTransactions: async ({
    id,
    query
  }: {
    id: number;
    query: PartnerTransactionQuery;
  }): Promise<PartnerTransactionPage> => {
    const res = await api.get<PartnerTransactionPage>(`${PARTNERS_URL}/${id}/transactions`, {
      params: toParams(query)
    });
    return res.data;
  },
  getActivity: async ({
    id,
    query
  }: {
    id: number;
    query: PartnerActivityQuery;
  }): Promise<PartnerActivityPage> => {
    const res = await api.get<PartnerActivityPage>(`${PARTNERS_URL}/${id}/activity`, {
      params: toParams(query)
    });
    return res.data;
  },
  getCredentials: async (partnerId: number): Promise<PartnerCredentialList> => {
    const res = await api.get<PartnerCredentialList>(credentialsUrl(partnerId));
    return res.data;
  },
  issueCredential: async ({
    partnerId,
    dto
  }: {
    partnerId: number;
    dto: IssuePartnerCredentialDto;
  }): Promise<IssuedPartnerCredential> => {
    const res = await api.post<IssuedPartnerCredential>(credentialsUrl(partnerId), dto);
    return res.data;
  },
  rotateCredential: async ({
    partnerId,
    credentialId,
    dto
  }: PartnerCredentialTarget & {
    dto: RotatePartnerCredentialDto;
  }): Promise<IssuedPartnerCredential> => {
    const res = await api.post<IssuedPartnerCredential>(
      `${credentialsUrl(partnerId)}/${credentialId}/rotate`,
      dto
    );
    return res.data;
  },
  revokeCredential: async ({
    partnerId,
    credentialId,
    dto
  }: PartnerCredentialTarget & { dto: RevokePartnerCredentialDto }): Promise<PartnerCredential> => {
    const res = await api.post<PartnerCredential>(
      `${credentialsUrl(partnerId)}/${credentialId}/revoke`,
      dto
    );
    return res.data;
  },
  /** IP Whitelist + giới hạn request/phút (thay toàn bộ, kèm `version`). */
  updateSecurity: async ({
    id,
    dto
  }: {
    id: number;
    dto: UpdatePartnerSecurityDto;
  }): Promise<Partner> => {
    const res = await api.put<Partner>(`${PARTNERS_URL}/${id}/security`, dto);
    return res.data;
  },
  /** Khoá kết nối: mọi request Partner API của đại lý bị từ chối trên mọi máy chủ. */
  lockConnection: async ({
    id,
    dto
  }: {
    id: number;
    dto: LockPartnerConnectionDto;
  }): Promise<Partner> => {
    const res = await api.post<Partner>(`${PARTNERS_URL}/${id}/lock`, dto);
    return res.data;
  },
  unlockConnection: async ({
    id,
    dto
  }: {
    id: number;
    dto: UnlockPartnerConnectionDto;
  }): Promise<Partner> => {
    const res = await api.post<Partner>(`${PARTNERS_URL}/${id}/unlock`, dto);
    return res.data;
  }
};
