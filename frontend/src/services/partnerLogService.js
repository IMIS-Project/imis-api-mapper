import api from "./api";

/**
 * Partner API log service.
 * MongoDB Collection: partner_api_logs
 *
 * Backend endpoints:
 *   GET /api/partner-logs?search&api_type&method&status&user_id&date_from&date_to&page&per_page
 *   GET /api/partner-logs/stats
 *   GET /api/partner-logs/:id
 */

export const getPartnerLogs = async (params = {}) => {
	const {
		search,
		api_type,
		method,
		status,
		user_id,
		date_from,
		date_to,
		page,
		per_page,
	} = params;

	const response = await api.get("/partner-logs", {
		params: {
			...(search ? { search } : {}),
			...(api_type ? { api_type } : {}),
			...(method ? { method } : {}),
			...(status ? { status } : {}),
			...(user_id !== undefined && user_id !== null && user_id !== ""
				? { user_id }
				: {}),
			...(date_from ? { date_from } : {}),
			...(date_to ? { date_to } : {}),
			...(page ? { page } : {}),
			...(per_page ? { per_page } : {}),
		},
	});
	return response.data;
};

export const getPartnerLogStats = async () => {
	const response = await api.get("/partner-logs/stats");
	return response.data;
};

export const getPartnerLogDetail = async (id) => {
	const response = await api.get(`/partner-logs/${id}`);
	return response.data;
};

export default {
	getPartnerLogs,
	getPartnerLogStats,
	getPartnerLogDetail,
};
