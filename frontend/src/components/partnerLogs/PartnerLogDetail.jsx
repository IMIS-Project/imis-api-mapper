import {
	AccessTime,
	CheckCircleOutline,
	ContentCopy,
	ErrorOutline,
	Hub,
	InfoOutlined,
	PersonOutline,
	Terminal,
} from "@mui/icons-material";
import {
	Alert,
	Box,
	Button,
	Chip,
	CircularProgress,
	Divider,
	Grid,
	Paper,
	Stack,
	Tab,
	Tabs,
	Tooltip,
	Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useMemo, useState } from "react";
import { useSnackbar } from "../../context/SnackbarContext";
import { useApiQuery } from "../../hooks/useApi";
import { formatLogDateTime } from "../../services/localTime";
import partnerLogService from "../../services/partnerLogService";
import MethodChip from "../common/MethodChip";
import StatusChip from "../common/StatusChip";

async function copyText(text) {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {}
	try {
		const area = document.createElement("textarea");
		area.value = text;
		area.style.position = "fixed";
		area.style.opacity = "0";
		document.body.appendChild(area);
		area.select();
		const ok = document.execCommand("copy");
		document.body.removeChild(area);
		return ok;
	} catch {
		return false;
	}
}

function formatJson(data) {
	if (data === null || data === undefined) return "—";
	if (typeof data === "string") {
		try {
			return JSON.stringify(JSON.parse(data), null, 2);
		} catch {
			return data;
		}
	}
	try {
		return JSON.stringify(data, null, 2);
	} catch {
		return String(data);
	}
}

function JsonBlock({ title, data, onCopy }) {
	const theme = useTheme();
	const formatted = useMemo(() => formatJson(data), [data]);
	const isEmpty = !data || (typeof data === "object" && Object.keys(data).length === 0);

	return (
		<Paper
			variant="outlined"
			sx={{
				p: 2,
				borderRadius: 2,
				bgcolor:
					theme.palette.mode === "dark"
						? alpha(theme.palette.background.paper, 0.4)
						: "#f8fafc",
				borderColor: theme.palette.divider,
			}}
		>
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					mb: 1.5,
				}}
			>
				<Typography variant="subtitle2" fontWeight={600}>
					{title}
				</Typography>
				{!isEmpty && (
					<Tooltip title="Copy JSON">
						<Button
							size="small"
							variant="text"
							startIcon={<ContentCopy sx={{ fontSize: "14px !important" }} />}
							onClick={() => onCopy(formatted, title)}
							sx={{ textTransform: "none", fontSize: "0.75rem", py: 0.25 }}
						>
							Copy
						</Button>
					</Tooltip>
				)}
			</Box>
			<Box
				component="pre"
				sx={{
					m: 0,
					p: 1.5,
					borderRadius: 1.5,
					bgcolor:
						theme.palette.mode === "dark"
							? alpha("#000", 0.3)
							: "#ffffff",
					border: `1px solid ${theme.palette.divider}`,
					fontFamily: "monospace",
					fontSize: "0.8rem",
					lineHeight: 1.5,
					maxHeight: 360,
					overflow: "auto",
					whiteSpace: "pre-wrap",
					wordBreak: "break-word",
					color: isEmpty ? "text.disabled" : "text.primary",
				}}
			>
				{formatted}
			</Box>
		</Paper>
	);
}

export default function PartnerLogDetail({ logSummary }) {
	const theme = useTheme();
	const { showSnackbar } = useSnackbar();
	const [activeTab, setActiveTab] = useState(0);

	const logId = logSummary?._id || logSummary?.id || logSummary?.request_id;

	const {
		data: detail,
		isLoading,
		isError,
	} = useApiQuery(
		["partner-log-detail", logId],
		() => partnerLogService.getPartnerLogDetail(logId),
		{
			enabled: Boolean(logId),
			staleTime: 60_000,
			initialData: logSummary,
		}
	);

	const activeLog = detail || logSummary;

	const handleCopy = async (val, label = "Value") => {
		if (!val) return;
		const ok = await copyText(val);
		if (ok) {
			showSnackbar(`${label} copied to clipboard`, "success");
		} else {
			showSnackbar("Could not copy to clipboard", "warning");
		}
	};

	if (isLoading && !activeLog) {
		return (
			<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
				<CircularProgress size={24} />
			</Box>
		);
	}

	const isSuccess =
		String(activeLog?.status || "").toUpperCase() === "SUCCESS" ||
		(activeLog?.status_code && activeLog.status_code < 400);

	return (
		<Box sx={{ p: 2.5, bgcolor: alpha(theme.palette.background.paper, 0.5) }}>
			{/* Meta Bar */}
			<Paper
				variant="outlined"
				sx={{
					p: 2,
					mb: 2.5,
					borderRadius: 2,
					bgcolor: theme.palette.background.paper,
					borderColor: theme.palette.divider,
				}}
			>
				<Grid container spacing={2} alignItems="center">
					<Grid item xs={12} sm={6} md={3}>
						<Typography variant="caption" color="text.secondary" display="block">
							Request ID
						</Typography>
						<Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
							<Typography variant="body2" fontFamily="monospace" fontWeight={600}>
								{activeLog?.request_id || "—"}
							</Typography>
							{activeLog?.request_id && (
								<Tooltip title="Copy Request ID">
									<Button
										size="small"
										onClick={() => handleCopy(activeLog.request_id, "Request ID")}
										sx={{ minWidth: 24, p: 0.25 }}
									>
										<ContentCopy sx={{ fontSize: 13 }} />
									</Button>
								</Tooltip>
							)}
						</Box>
					</Grid>

					<Grid item xs={12} sm={6} md={3}>
						<Typography variant="caption" color="text.secondary" display="block">
							Correlation ID
						</Typography>
						<Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
							<Typography
								variant="body2"
								fontFamily="monospace"
								sx={{ wordBreak: "break-all" }}
							>
								{activeLog?.correlation_id || "—"}
							</Typography>
							{activeLog?.correlation_id && (
								<Tooltip title="Copy Correlation ID">
									<Button
										size="small"
										onClick={() => handleCopy(activeLog.correlation_id, "Correlation ID")}
										sx={{ minWidth: 24, p: 0.25 }}
									>
										<ContentCopy sx={{ fontSize: 13 }} />
									</Button>
								</Tooltip>
							)}
						</Box>
					</Grid>

					<Grid item xs={6} sm={3} md={2}>
						<Typography variant="caption" color="text.secondary" display="block">
							User ID / Caller
						</Typography>
						<Typography variant="body2" fontWeight={600}>
							{activeLog?.user_id !== undefined && activeLog?.user_id !== null
								? `User #${activeLog.user_id}`
								: "—"}
						</Typography>
					</Grid>

					<Grid item xs={6} sm={3} md={2}>
						<Typography variant="caption" color="text.secondary" display="block">
							Client IP
						</Typography>
						<Typography variant="body2" fontFamily="monospace">
							{activeLog?.client_ip || "—"}
						</Typography>
					</Grid>

					<Grid item xs={12} sm={6} md={2}>
						<Typography variant="caption" color="text.secondary" display="block">
							User Agent
						</Typography>
						<Tooltip title={activeLog?.user_agent || ""}>
							<Typography
								variant="body2"
								noWrap
								sx={{ maxWidth: 160, color: "text.secondary" }}
							>
								{activeLog?.user_agent || "—"}
							</Typography>
						</Tooltip>
					</Grid>
				</Grid>

				<Divider sx={{ my: 1.5 }} />

				<Grid container spacing={2} alignItems="center">
					<Grid item xs={12} sm={6} md={4}>
						<Typography variant="caption" color="text.secondary" display="block">
							Timestamp (UTC)
						</Typography>
						<Typography variant="body2">
							{formatLogDateTime(activeLog?.timestamp)}
						</Typography>
					</Grid>

					<Grid item xs={6} sm={3} md={4}>
						<Typography variant="caption" color="text.secondary" display="block">
							API Type / Action
						</Typography>
						<Chip
							size="small"
							label={activeLog?.api_type || "partner_api"}
							sx={{ fontWeight: 600, fontFamily: "monospace" }}
						/>
					</Grid>

					<Grid item xs={6} sm={3} md={4}>
						<Typography variant="caption" color="text.secondary" display="block">
							Duration
						</Typography>
						<Typography
							variant="body2"
							fontWeight={600}
							sx={{
								color:
									activeLog?.response_time_ms < 500
										? "success.main"
										: activeLog?.response_time_ms < 1500
										? "warning.main"
										: "error.main",
							}}
						>
							{activeLog?.response_time_ms !== null && activeLog?.response_time_ms !== undefined
								? `${activeLog.response_time_ms} ms`
								: "—"}
						</Typography>
					</Grid>
				</Grid>
			</Paper>

			{/* Tabs for Request / Response / Error / Raw */}
			<Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}>
				<Tabs
					value={activeTab}
					onChange={(_, val) => setActiveTab(val)}
					textColor="primary"
					indicatorColor="primary"
				>
					<Tab label="Request Payload" sx={{ textTransform: "none", fontWeight: 600 }} />
					<Tab label="Response Payload" sx={{ textTransform: "none", fontWeight: 600 }} />
					{activeLog?.error && (
						<Tab
							label="Error Details"
							sx={{
								textTransform: "none",
								fontWeight: 600,
								color: "error.main",
							}}
						/>
					)}
					<Tab label="Full Raw Document" sx={{ textTransform: "none", fontWeight: 600 }} />
				</Tabs>
			</Box>

			{/* Tab 0: Request Payload */}
			{activeTab === 0 && (
				<Box>
					<JsonBlock
						title="Request Body / Parameters (Redacted)"
						data={activeLog?.request_payload}
						onCopy={handleCopy}
					/>
				</Box>
			)}

			{/* Tab 1: Response Payload */}
			{activeTab === 1 && (
				<Box>
					<JsonBlock
						title="Response Payload"
						data={activeLog?.response_payload}
						onCopy={handleCopy}
					/>
				</Box>
			)}

			{/* Tab 2: Error (if present) */}
			{activeTab === 2 && activeLog?.error && (
				<Box>
					<Alert severity="error" sx={{ mb: 2 }}>
						This request encountered an error or unhandled exception.
					</Alert>
					<JsonBlock
						title="Error Information"
						data={activeLog?.error}
						onCopy={handleCopy}
					/>
				</Box>
			)}

			{/* Raw Document Tab */}
			{((activeTab === 2 && !activeLog?.error) || activeTab === 3) && (
				<Box>
					<JsonBlock
						title="MongoDB BSON Document"
						data={activeLog}
						onCopy={handleCopy}
					/>
				</Box>
			)}
		</Box>
	);
}
