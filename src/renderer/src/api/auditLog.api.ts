import { api } from "@renderer/api/client";
import { ApiResponse, AuditLogProps } from "@shared/types";
import queryString from "query-string";

export interface AuditLogQuery {
  current: number;
  pageSize: number;
  /** Một model, hoặc nhiều model cùng nghĩa (vd `Customer` + `User`) lọc bằng `in`. */
  model?: string | string[];
  userId?: number;
  /** Thao tác (`StaffAuditLog.Action`): CREATE / UPDATE / DELETE. */
  action?: string;
  fromDate?: string;
  toDate?: string;
}

export const auditLogApi = {
  getAll: async (params: AuditLogQuery): Promise<ApiResponse<AuditLogProps>> => {
    const { current, pageSize, model, userId, action, fromDate, toDate } = params;

    const filter: Record<string, unknown> = {};

    if (userId !== undefined && userId !== null) {
      filter.userId = userId;
    }

    if (action) {
      filter.action = action;
    }

    if (Array.isArray(model)) {
      if (model.length === 1) filter.model = model[0];
      else if (model.length > 1) filter.model = { in: model };
    } else if (model) {
      filter.model = model;
    }

    if (fromDate && toDate) {
      filter.timestamp = {
        between: [fromDate, toDate]
      };
    }

    const queryObject: Record<string, unknown> = {
      current,
      pageSize,
      sort: "timestamp.desc"
    };

    if (Object.keys(filter).length > 0) {
      queryObject.filter = JSON.stringify(filter);
    }

    const query = queryString.stringify(queryObject, {
      skipEmptyString: true,
      skipNull: true
    });

    const res = await api.get(`/pos/audit-log?${query}`);

    return res.data;
  }
};
