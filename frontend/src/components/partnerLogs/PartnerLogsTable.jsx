import {
	ContentCopy,
	ExpandMore,
	KeyboardArrowDown,
	KeyboardArrowUp,
	SearchOff,
} from "@mui/icons-material";
import {
	Box,
	Collapse,
	IconButton,
	LinearProgress,
	Paper,
	Skeleton,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Tooltip,
	Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { Fragment } from "react";
import { useSnackbar } from "../../context/SnackbarContext";
import { formatLogDateTime } from "../../services/localTime";
import MethodChip from "../common/MethodChip";
import StatusChip from "../common/StatusChip";
import PartnerLogDetail from "./PartnerLogDetail";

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

function timeColor(ms, theme) {
	if (ms === null || ms === undefined) return theme.palette.text.disabled;
	if (ms < 300) return theme.palette.success.main;
	if (ms < 1000) return theme.palette.warning.main;
	return theme.palette.error.main;
}

function statusColor(code, status, theme) {
	if (String(status || "").toUpperCase() === "SUCCESS" || (code && code < 400)) {
		return theme.palette.success.main;
	}
	return theme.palette.error.main;
}

export default function PartnerLogsTable({
	logs = [],
	isLoading,
	expandedId,
	onToggleExpand,
}) {
	const theme = useTheme();
	const { showSnackbar } = useSnackbar();

	const handleCopy = async (e, text, label = "Value") => {
		e.stopPropagation();
		if (!text) return;
		const ok = await copyText(text);
		if (ok) {
			showSnackbar(`${label} copied to clipboard`, "success");
		}
	};

	return (
		<TableContainer
			component={Paper}
			variant="outlined"
			sx={{
				borderRadius: 2,
				borderColor: theme.palette.divider,
				overflow: "hidden",
			}}
		>
			{isLoading && <LinearProgress sx={{ height: 2 }} />}
			<Table size="medium">
				<TableHead
					sx={{
						bgcolor:
							theme.palette.mode === "dark"
								? alpha(theme.palette.background.paper, 0.6)
								: "#f8fafc",
					}}
				>
					<TableRow>
						<TableCell sx={{ width: 48, p: 1 }} />
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }}>Timestamp</TableCell>
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }}>Request ID</TableCell>
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }}>Method & Path</TableCell>
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }}>API Type</TableCell>
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }}>Client IP / Caller</TableCell>
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }}>Status</TableCell>
						<TableCell sx={{ fontWeight: 600, fontSize: "0.8rem" }} align="right">
							Duration
						</TableCell>
					</TableRow>
				</TableHead>

				<TableBody>
					{isLoading && logs.length === 0 ? (
						Array.from({ length: 6 }).map((_, i) => (
							<TableRow key={`skeleton-${i}`}>
								<TableCell colSpan={8} sx={{ py: 2 }}>
									<Skeleton variant="text" height={24} />
								</TableCell>
							</TableRow>
						))
					) : logs.length === 0 ? (
						<TableRow>
							<TableCell colSpan={8} align="center" sx={{ py: 6 }}>
								<Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
									<SearchOff sx={{ fontSize: 36, color: "text.disabled" }} />
									<Typography variant="body2" color="text.secondary">
										No partner logs match the current query
									</Typography>
								</Box>
							</TableCell>
						</TableRow>
					) : (
						logs.map((row) => {
							const rowKey = row.id || row._id || row.request_id;
							const isExpanded = expandedId === rowKey;
							const isSuccess =
								String(row.status || "").toUpperCase() === "SUCCESS" ||
								(row.status_code && row.status_code < 400);

							return (
								<Fragment key={rowKey}>
									<TableRow
										hover
										onClick={() => onToggleExpand(rowKey)}
										sx={{
											cursor: "pointer",
											bgcolor: isExpanded
												? alpha(theme.palette.primary.main, 0.04)
												: "inherit",
											"& > td": {
												borderBottom: isExpanded
													? `1px solid ${theme.palette.divider}`
													: undefined,
											},
										}}
									>
										<TableCell sx={{ p: 1, textAlign: "center" }}>
											<IconButton size="small" onClick={(e) => {
												e.stopPropagation();
												onToggleExpand(rowKey);
											}}>
												{isExpanded ? (
													<KeyboardArrowUp fontSize="small" />
												) : (
													<KeyboardArrowDown fontSize="small" />
												)}
											</IconButton>
										</TableCell>

										<TableCell sx={{ whiteSpace: "nowrap", fontSize: "0.85rem" }}>
											{formatLogDateTime(row.timestamp)}
										</TableCell>

										<TableCell>
											<Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
												<Typography
													variant="body2"
													fontFamily="monospace"
													fontWeight={600}
													sx={{ fontSize: "0.8rem" }}
												>
													{row.request_id || "—"}
												</Typography>
												{row.request_id && (
													<Tooltip title="Copy Request ID">
														<IconButton
															size="small"
															onClick={(e) => handleCopy(e, row.request_id, "Request ID")}
															sx={{ p: 0.25 }}
														>
															<ContentCopy sx={{ fontSize: 13 }} />
														</IconButton>
													</Tooltip>
												)}
											</Box>
										</TableCell>

										<TableCell>
											<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
												<MethodChip method={row.method || "POST"} />
												<Typography
													variant="body2"
													fontFamily="monospace"
													sx={{
														fontSize: "0.8rem",
														maxWidth: { xs: 160, sm: 260, md: 360 },
														overflow: "hidden",
														textOverflow: "ellipsis",
														whiteSpace: "nowrap",
													}}
													title={row.path}
												>
													{row.path || "—"}
												</Typography>
											</Box>
										</TableCell>

										<TableCell>
											<Typography
												variant="caption"
												sx={{
													px: 1,
													py: 0.25,
													borderRadius: 1,
													bgcolor: alpha(theme.palette.info.main, 0.1),
													color: theme.palette.info.main,
													fontFamily: "monospace",
													fontWeight: 600,
												}}
											>
												{row.api_type || "partner_api"}
											</Typography>
										</TableCell>

										<TableCell>
											<Box sx={{ display: "flex", flexDirection: "column" }}>
												<Typography variant="body2" fontFamily="monospace" sx={{ fontSize: "0.8rem" }}>
													{row.client_ip || "—"}
												</Typography>
												{row.user_id !== undefined && row.user_id !== null && (
													<Typography variant="caption" color="text.secondary">
														User #{row.user_id}
													</Typography>
												)}
											</Box>
										</TableCell>

										<TableCell>
											<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
												<StatusChip status={row.status || (isSuccess ? "SUCCESS" : "FAILED")} />
												{row.status_code && (
													<Typography
														variant="caption"
														sx={{
															fontWeight: 600,
															color: statusColor(row.status_code, row.status, theme),
														}}
													>
														{row.status_code}
													</Typography>
												)}
											</Box>
										</TableCell>

										<TableCell align="right">
											<Typography
												variant="body2"
												fontWeight={600}
												sx={{
													fontFamily: "monospace",
													fontSize: "0.8rem",
													color: timeColor(row.response_time_ms, theme),
												}}
											>
												{row.response_time_ms !== null && row.response_time_ms !== undefined
													? `${row.response_time_ms} ms`
													: "—"}
											</Typography>
										</TableCell>
									</TableRow>

									{/* Expanded Detail Row */}
									<TableRow>
										<TableCell colSpan={8} sx={{ p: 0, borderBottom: isExpanded ? undefined : "none" }}>
											<Collapse in={isExpanded} timeout="auto" unmountOnExit>
												<PartnerLogDetail logSummary={row} />
											</Collapse>
										</TableCell>
									</TableRow>
								</Fragment>
							);
						})
					)}
				</TableBody>
			</Table>
		</TableContainer>
	);
}
