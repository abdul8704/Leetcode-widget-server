const https = require("https");
const express = require("express");
const app = express();

const LEETCODE_HANDLE = "abdulaziz120";
const LEETCODE_GRAPHQL = "https://leetcode.com/graphql";

function graphqlRequest(query, variables) {
	const body = JSON.stringify({ query, variables });

	return new Promise((resolve, reject) => {
		const req = https.request(
			LEETCODE_GRAPHQL,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Content-Length": Buffer.byteLength(body),
				},
			},
			(res) => {
				let data = "";
				res.on("data", (chunk) => {
					data += chunk;
				});
				res.on("end", () => {
					try {
						const parsed = JSON.parse(data);
						if (parsed.errors && parsed.errors.length) {
							reject(new Error(parsed.errors[0].message));
							return;
						}
						resolve(parsed.data);
					} catch (error) {
						reject(error);
					}
				});
			}
		);

		req.on("error", reject);
		req.write(body);
		req.end();
	});
}

async function fetchSolvedCount(username) {
	const query = `
		query userProblemsSolved($username: String!) {
			matchedUser(username: $username) {
				submitStatsGlobal {
					acSubmissionNum {
						difficulty
						count
					}
				}
			}
		}
	`;

	const data = await graphqlRequest(query, { username });
	const items =
		data &&
		data.matchedUser &&
		data.matchedUser.submitStatsGlobal &&
		data.matchedUser.submitStatsGlobal.acSubmissionNum;

	if (!items) {
		return { total: 0, easy: 0, medium: 0, hard: 0 };
	}

	const byDifficulty = items.reduce((acc, item) => {
		acc[item.difficulty.toLowerCase()] = item.count;
		return acc;
	}, {});

	return {
		total: byDifficulty.all || 0,
		easy: byDifficulty.easy || 0,
		medium: byDifficulty.medium || 0,
		hard: byDifficulty.hard || 0,
	};
}

async function fetchRecentAc(username, limit = 10) {
	const query = `
		query recentAcSubmissions($username: String!, $limit: Int!) {
			recentAcSubmissionList(username: $username, limit: $limit) {
				id
				title
				titleSlug
				timestamp
			}
		}
	`;

	const data = await graphqlRequest(query, { username, limit });
	const list = data && data.recentAcSubmissionList;

	if (!Array.isArray(list)) {
		return [];
	}

	return list.map((item) => {
		const seconds = Number(item.timestamp);
		const date = new Date(seconds * 1000);

		return {
			id: item.id,
			title: item.title,
			titleSlug: item.titleSlug,
			timestamp: item.timestamp,
			date: date.toISOString(),
		};
	});
}

function getDailyUniqueAcCounts(recentAc) {
	const byDate = new Map();

	recentAc.forEach((item) => {
		const seconds = Number(item.timestamp);
		if (!Number.isFinite(seconds)) {
			return;
		}
		const dateKey = new Date(seconds * 1000).toISOString().slice(0, 10);
		if (!byDate.has(dateKey)) {
			byDate.set(dateKey, new Set());
		}
		if (item.titleSlug) {
			byDate.get(dateKey).add(item.titleSlug);
		}
	});

	return byDate;
}

function getLastNDatesUtc(days) {
	const today = new Date();
	const dates = [];
	for (let i = days - 1; i >= 0; i -= 1) {
		const date = new Date(Date.UTC(
			today.getUTCFullYear(),
			today.getUTCMonth(),
			today.getUTCDate() - i
		));
		dates.push(date.toISOString().slice(0, 10));
	}
	return dates;
}

function formatDateLabel(dateKey) {
	const [year, month, day] = dateKey.split("-").map((part) => Number(part));
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.toLocaleString("en-US", {
		timeZone: "UTC",
		month: "short",
		day: "numeric",
	});
}

async function fetchRecentAcDailyCounts(username, limit = 200) {
	const recent = await fetchRecentAc(username, limit);
	const byDate = getDailyUniqueAcCounts(recent);
	const dates = getLastNDatesUtc(7);
	const counts = dates.map((dateKey) => {
		const set = byDate.get(dateKey);
		return set ? set.size : 0;
	});
	const daily = {};
	for (let i = 0; i < dates.length; i += 1) {
		daily[formatDateLabel(dates[i])] = counts[i];
	}

	return { dates, counts, daily };
}

const test = async (handle) => {
    try{
        const count = await fetchSolvedCount(handle);
		const dailyCounts = await fetchRecentAcDailyCounts(handle);

        let ret = {};
        ret["total"] = count.total;
        ret["easy"] = count.easy;
        ret["medium"] = count.medium;
        ret["hard"] = count.hard;
		ret["daily"] = dailyCounts.daily;

        return ret;
    } catch (error) {
        console.error("Error:", error);
    }
}

app.get("/leetcode/stats/:handle", async (req, res) => {
	const handle = req.params.handle;
    const data = await test(handle);
    res.status(200).json(data);
})

app.listen(4000, () => {
    console.log("Server is running on port 4000");
});