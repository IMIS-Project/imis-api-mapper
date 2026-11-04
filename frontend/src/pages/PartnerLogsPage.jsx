import {
	AccessTime,
	CheckCircleOutline,
	Clear,
	ErrorOutline,
	FilterAlt,
	FilterAltOff,
	Hub,
	Refresh,
	Search,
	Storage,
} from "@mui/icons-material";
import {
	Alert,
	Box,
	Button,
	Card,
	CardContent,
	Chip,
	CircularProgress,
	FormControlLabel,
	Grid,
	IconButton,
	InputAdornment,
	MenuItem,
	Paper,
	Stack,
	Switch,
	TablePagination,
	TextField,
	Tooltip,
	Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useEffect, useMemo, useState } from "react";
import PartnerLogsTable from "../components/partnerLogs/PartnerLogsTable";
import { useSnackbar } from "../context/SnackbarContext";
import { useApiQuery } from "../hooks/useApi";
import partnerLogService from "../services/partnerLogService";

const PAGE_SIZES = [10, 25, 50, 100];
const METHOD_OPTIONS = ["GET", "POST", "PUT", "DELETE", "PATCH"];
const STATUS_OPTIONS = ["SUCCESS", "FAILED"];
const AUTO_REFRESH_MS = 15_000;

export default function PartnerLogsPage() {
	const theme = useTheme();
	const { showSnackbar } = useSnackbar();

	// Filter states
	const [searchInput, setSearchInput] = useState("");
	const [appliedSearch, setAppliedSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState("");
	const [methodFilter, setMethodFilter] = useState("");
	const [apiTypeFilter, setApiTypeFilter] = useState("");
	const [userIdFilter, setUserIdFilter] = useState("");
	const [dateFrom, setDateFrom] = useState("");
	const [dateTo, setDateTo] = useState("");

	const [page, setPage] = useState(1);
	const [perPage, setPerPage] = useState(25);
	const [autoRefresh, setAutoRefresh] = useState(false);
	const [expandedId, setExpandedId] = useState(null);

	// Fetch Stats
	const {
		data: stats,
		refetch: refetchStats,
	} = useApiQuery(
		["partner-logs-stats"],
		() => partnerLogService.getPartnerLogStats(),
		{
			refetchInterval: autoRefresh ? AUTO_REFRESH_MS : false,
			staleTime: 10_000,
		}
	);

	// Fetch List
	const queryParams = useMemo(() => ({
		search: appliedSearch.trim() || undefined,
		status: statusFilter || undefined,
		method: methodFilter || undefined,
		api_type: apiTypeFilter.trim() || undefined,
		user_id: userIdFilter.trim() ? parseInt(userIdFilter.trim(), 10) : undefined,
		date_from: dateFrom ? new Date(dateFrom).toISOString() : undefined,
		date_to: dateTo ? new Date(dateTo).toISOString() : undefined,
		page,
		per_page: perPage,
	}), [appliedSearch, statusFilter, methodFilter, apiTypeFilter, userIdFilter, dateFrom, dateTo, page, perPage]);

	const {
		data: logsData,
		isLoading,
		isFetching,
		refetch: refetchLogs,
	} = useApiQuery(
		["partner-logs-list", queryParams],
		() => partnerLogService.getPartnerLogs(queryParams),
		{
			refetchInterval: autoRefresh ? AUTO_REFRESH_MS : false,
			staleTime: 10_000,
		}
	);

	const handleSearchSubmit = (e) => {
		if (e) e.preventDefault();
		setAppliedSearch(searchInput);
		setPage(1);
	};

	const handleResetFilters = () => {
		setSearchInput("");
		setAppliedSearch("");
		setStatusFilter("");
		setMethodFilter("");
		setApiTypeFilter("");
		setUserIdFilter("");
		setDateFrom("");
		setDateTo("");
		setPage(1);
	};

	const hasActiveFilters = Boolean(
		appliedSearch ||
		statusFilter ||
		methodFilter ||
		apiTypeFilter ||
		userIdFilter ||
		dateFrom ||
		dateTo
	);

	const handleRefresh = () => {
		refetchLogs();
		refetchStats();
		showSnackbar("Refreshed partner logs", "info");
	};

	const handleToggleExpand = (id) => {
		setExpandedId((prev) => (prev === id ? null : id));
	};

	return (
		<Box sx={{ pb: 6 }}>
			{/* Page Header */}
			<Box
				sx={{
					display: "flex",
					flexDirection: { xs: "column", sm: "row" },
					justifyContent: "space-between",
					alignItems: { xs: "flex-start", sm: "center" },
					gap: 2,
					mb: 3,
				}}
			>
				<Box>
					<Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
						<Typography variant="h5" fontWeight={700}>
							Partner API Logs
						</Typography>
						<Chip
							icon={<Storage sx={{ fontSize: "16px !important" }} />}
							label="MongoDB • partner_api_logs"
							size="small"
							color="primary"
							variant="outlined"
							sx={{ fontWeight: 600, fontFamily: "monospace" }}
						/>
					</Box>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						Inspect authenticated partner login calls, correlation contexts, payloads, and response latencies
					</Typography>
				</Box>

				<Stack direction="row" spacing={1.5} alignItems="center">
					<FormControlLabel
						control={
							<Switch
								size="small"
								checked={autoRefresh}
								onChange={(e) => setAutoRefresh(e.target.checked)}
							/>
						}
						label={
							<Typography variant="caption" color="text.secondary">
								Auto (15s)
							</Typography>
						}
					/>

					<Button
						variant="outlined"
						size="small"
						startIcon={
							isFetching ? <CircularProgress size={16} /> : <Refresh />
						}
						onClick={handleRefresh}
						disabled={isFetching}
						sx={{ textTransform: "none", fontWeight: 600 }}
					>
						Refresh
					</Button>
				</Stack>
			</Box>

			{/* Top Metric Cards */}
			<Grid container spacing={2} sx={{ mb: 3 }}>
				<Grid item xs={12} sm={6} md={3}>
					<Card variant="outlined" sx={{ borderRadius: 2 }}>
						<CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
								<Typography variant="caption" color="text.secondary" fontWeight={600}>
									TOTAL LOGS
								</Typography>
								<Storage fontSize="small" sx={{ color: "primary.main", opacity: 0.8 }} />
							</Box>
							<Typography variant="h5" fontWeight={700} sx={{ mt: 1 }}>
								{stats?.total_logs !== undefined ? stats.total_logs.toLocaleString() : "—"}
							</Typography>
						</CardContent>
					</Card>
				</Grid>

				<Grid item xs={12} sm={6} md={3}>
					<Card variant="outlined" sx={{ borderRadius: 2 }}>
						<CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
								<Typography variant="caption" color="text.secondary" fontWeight={600}>
									SUCCESSFUL CALLS
								</Typography>
								<CheckCircleOutline fontSize="small" sx={{ color: "success.main" }} />
							</Box>
							<Typography variant="h5" fontWeight={700} sx={{ mt: 1, color: "success.main" }}>
								{stats?.success_count !== undefined ? stats.success_count.toLocaleString() : "—"}
							</Typography>
						</CardContent>
					</Card>
				</Grid>

				<Grid item xs={12} sm={6} md={3}>
					<Card variant="outlined" sx={{ borderRadius: 2 }}>
						<CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
								<Typography variant="caption" color="text.secondary" fontWeight={600}>
									FAILED CALLS
								</Typography>
								<ErrorOutline fontSize="small" sx={{ color: "error.main" }} />
							</Box>
							<Typography variant="h5" fontWeight={700} sx={{ mt: 1, color: stats?.failed_count > 0 ? "error.main" : "text.primary" }}>
								{stats?.failed_count !== undefined ? stats.failed_count.toLocaleString() : "—"}
							</Typography>
						</CardContent>
					</Card>
				</Grid>

				<Grid item xs={12} sm={6} md={3}>
					<Card variant="outlined" sx={{ borderRadius: 2 }}>
						<CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
								<Typography variant="caption" color="text.secondary" fontWeight={600}>
									AVG LATENCY
								</Typography>
								<AccessTime fontSize="small" sx={{ color: "warning.main" }} />
							</Box>
							<Typography variant="h5" fontWeight={700} sx={{ mt: 1 }}>
								{stats?.avg_response_time_ms !== undefined ? `${stats.avg_response_time_ms} ms` : "—"}
							</Typography>
						</CardContent>
					</Card>
				</Grid>
			</Grid>

			{/* Filter Bar */}
			<Paper
				variant="outlined"
				sx={{
					p: 2,
					mb: 3,
					borderRadius: 2,
					bgcolor: theme.palette.background.paper,
					borderColor: theme.palette.divider,
				}}
			>
				<form onSubmit={handleSearchSubmit}>
					<Grid container spacing={2} alignItems="center">
						<Grid item xs={12} md={4}>
							<TextField
								fullWidth
								size="small"
								placeholder="Search request ID, correlation, path, IP, user..."
								value={searchInput}
								onChange={(e) => setSearchInput(e.target.value)}
								InputProps={{
									startAdornment: (
										<InputAdornment position="start">
											<Search fontSize="small" color="action" />
										</InputAdornment>
									),
									endAdornment: searchInput && (
										<InputAdornment position="end">
											<IconButton
												size="small"
												onClick={() => {
													setSearchInput("");
													setAppliedSearch("");
													setPage(1);
												}}
											>
												<Clear fontSize="small" />
											</IconButton>
										</InputAdornment>
									),
								}}
							/>
						</Grid>

						<Grid item xs={6} sm={4} md={2}>
							<TextField
								select
								fullWidth
								size="small"
								label="Status"
								value={statusFilter}
								onChange={(e) => {
									setStatusFilter(e.target.value);
									setPage(1);
								}}
							>
								<MenuItem value="">All Statuses</MenuItem>
								{STATUS_OPTIONS.map((st) => (
									<MenuItem key={st} value={st}>
										{st}
									</MenuItem>
								))}
							</TextField>
						</Grid>

						<Grid item xs={6} sm={4} md={2}>
							<TextField
								select
								fullWidth
								size="small"
								label="Method"
								value={methodFilter}
								onChange={(e) => {
									setMethodFilter(e.target.value);
									setPage(1);
								}}
							>
								<MenuItem value="">All Methods</MenuItem>
								{METHOD_OPTIONS.map((m) => (
									<MenuItem key={m} value={m}>
										{m}
									</MenuItem>
								))}
							</TextField>
						</Grid>

						<Grid item xs={6} sm={4} md={2}>
							<TextField
								fullWidth
								size="small"
								label="API Type"
								placeholder="partner_api_login"
								value={apiTypeFilter}
								onChange={(e) => {
									setApiTypeFilter(e.target.value);
									setPage(1);
								}}
							/>
						</Grid>

						<Grid item xs={6} sm={4} md={2}>
							<TextField
								fullWidth
								size="small"
								label="User ID"
								placeholder="e.g. 623"
								type="number"
								value={userIdFilter}
								onChange={(e) => {
									setUserIdFilter(e.target.value);
									setPage(1);
								}}
							/>
						</Grid>

						<Grid item xs={12} sm={6} md={3}>
							<TextField
								fullWidth
								size="small"
								label="Date From"
								type="datetime-local"
								value={dateFrom}
								onChange={(e) => {
									setDateFrom(e.target.value);
									setPage(1);
								}}
								InputLabelProps={{ shrink: true }}
							/>
						</Grid>

						<Grid item xs={12} sm={6} md={3}>
							<TextField
								fullWidth
								size="small"
								label="Date To"
								type="datetime-local"
								value={dateTo}
								onChange={(e) => {
									setDateTo(e.target.value);
									setPage(1);
								}}
								InputLabelProps={{ shrink: true }}
							/>
						</Grid>

						<Grid item xs={12} md={6}>
							<Stack direction="row" spacing={1} justifyContent={{ xs: "flex-start", md: "flex-end" }}>
								<Button
									type="submit"
									variant="contained"
									size="small"
									sx={{ textTransform: "none", fontWeight: 600, px: 2.5 }}
								>
									Apply Filters
								</Button>
								{hasActiveFilters && (
									<Button
										variant="outlined"
										color="inherit"
										size="small"
										startIcon={<FilterAltOff />}
										onClick={handleResetFilters}
										sx={{ textTransform: "none" }}
									>
										Clear Filters
									</Button>
								)}
							</Stack>
						</Grid>
					</Grid>
				</form>
			</Paper>

			{/* Logs Table */}
			<PartnerLogsTable
				logs={logsData?.items || []}
				isLoading={isLoading}
				expandedId={expandedId}
				onToggleExpand={handleToggleExpand}
			/>

			{/* Pagination */}
			<Box sx={{ display: "flex", justifyContent: "flex-end", mt: 2 }}>
				<TablePagination
					component="div"
					count={logsData?.total ?? 0}
					page={page - 1}
					onPageChange={(_, newPage) => setPage(newPage + 1)}
					rowsPerPage={perPage}
					onRowsPerPageChange={(e) => {
						setPerPage(parseInt(e.target.value, 10));
						setPage(1);
					}}
					rowsPerPageOptions={PAGE_SIZES}
					labelRowsPerPage="Rows per page:"
					sx={{
						border: `1px solid ${theme.palette.divider}`,
						borderRadius: 2,
						bgcolor: theme.palette.background.paper,
					}}
				/>
			</Box>
		</Box>
	);
}
