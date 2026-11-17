"""三大县域数据挖掘模块: 生活方式原型聚类(GMM+PCA)、马氏距离气候相似与高性价比平替、帕累托前沿与空间亮点徽章."""

from __future__ import annotations

import json
import sqlite3
from typing import Any

import numpy as np
from scipy.spatial.distance import cdist
from sklearn.decomposition import PCA
from sklearn.mixture import GaussianMixture
from sklearn.preprocessing import StandardScaler

CLUSTER_SPECS = [
    (0, "高原清凉净空型", "#0ea5e9"),
    (1, "华南暖冬湿润型", "#f97316"),
    (2, "低纬温和常春型", "#10b981"),
    (3, "都市圈高配便利型", "#6366f1"),
    (4, "北国避暑低成本型", "#3b82f6"),
    (5, "山水人文慢城型", "#8b5cf6"),
    (6, "内陆四季均衡安居型", "#d97706"),
]
MUNI_PROVS = {"11", "12", "31", "50"}
CLUSTER_WEIGHTS = np.array([1.7, 1.4, 0.7, 1.0, 1.5, 0.6, 1.1, 1.1, 1.5, 1.7])


def _haversine_matrix(lat_deg: np.ndarray, lng_deg: np.ndarray) -> np.ndarray:
    lat = np.radians(lat_deg)[:, None]
    lng = np.radians(lng_deg)[:, None]
    dlat = lat - lat.T
    dlng = lng - lng.T
    a = np.sin(dlat * 0.5) ** 2 + np.cos(lat) * np.cos(lat.T) * (np.sin(dlng * 0.5) ** 2)
    return 2.0 * 6371.0 * np.arcsin(np.clip(np.sqrt(a), 0.0, 1.0))


def _cluster_prototypes(ctx: dict[str, Any]) -> tuple[np.ndarray, list[str], np.ndarray, np.ndarray, list[tuple]]:
    imp = ctx["impute"]
    prov = ctx["prov_codes"]
    types = ctx["types"]
    tjan = imp(ctx["temp_jan"], prov)
    tjul = imp(ctx["temp_jul"], prov)
    hum = imp(ctx["humidity_annual"], prov)
    muggy = np.maximum(0.0, imp(ctx["muggy_days"], prov))
    elev = np.maximum(0.0, imp(ctx["elev"], prov))
    pm25 = imp(ctx["pm25_chap"], prov)
    p_eff = ctx["p_eff"]
    ln_peff = np.log(p_eff)
    v_slow = ctx["v_slow"]
    vil = ctx["traditional_villages"]

    x_raw = np.column_stack([
        tjan, tjul, hum, np.log1p(muggy), np.log1p(elev), pm25,
        ctx["k_hsr"], ctx["k_3a"], ln_peff, v_slow,
    ])
    z_std = StandardScaler().fit_transform(x_raw)
    pca_xy = np.round(PCA(n_components=2, random_state=42).fit_transform(z_std), 3)
    z_w = z_std * CLUSTER_WEIGHTS

    anchors = [
        elev >= 2500.0,
        (tjan >= 11.0) & (muggy >= 60.0) & (p_eff < 14000.0) & (v_slow < 0.45),
        (tjan >= 6.0) & (tjul <= 23.5) & (elev >= 800.0) & (elev < 2400.0),
        (p_eff >= 16000.0) & (ctx["k_hsr"] >= 0.5) & (ctx["k_3a"] >= 0.5),
        (tjan <= -9.0) & (elev < 1800.0),
        (v_slow >= 0.52) & (vil >= 8.0) & (p_eff < 14000.0) & (elev < 2000.0),
        (tjan > -6.0) & (tjan < 6.0) & (tjul >= 25.0) & (p_eff < 11000.0) & (v_slow < 0.35),
    ]
    g_mean = z_w.mean(axis=0)
    means_init = np.array([z_w[m].mean(axis=0) if m.sum() >= 3 else g_mean for m in anchors])
    raw_labels = GaussianMixture(
        n_components=7, covariance_type="spherical", reg_covar=0.10,
        means_init=means_init, random_state=42,
    ).fit_predict(z_w)

    m_elev = {g: float(elev[raw_labels == g].mean()) for g in range(7)}
    m_tjan = {g: float(tjan[raw_labels == g].mean()) for g in range(7)}
    m_tjul = {g: float(tjul[raw_labels == g].mean()) for g in range(7)}
    m_muggy = {g: float(muggy[raw_labels == g].mean()) for g in range(7)}
    m_metro = {
        g: float((ctx["k_hsr"][raw_labels == g] + ctx["k_3a"][raw_labels == g]).mean()
                 + 0.5 * ln_peff[raw_labels == g].mean())
        for g in range(7)
    }
    m_slow = {g: float(v_slow[raw_labels == g].mean()) for g in range(7)}

    rem = set(range(7))
    picks = [
        lambda s: max(s, key=lambda g: m_elev[g]),
        lambda s: max(s, key=lambda g: m_tjan[g] + 0.08 * m_muggy[g]),
        lambda s: max(s, key=lambda g: m_tjan[g] - 0.8 * max(0.0, m_tjul[g] - 24.0)),
        lambda s: max(s, key=lambda g: m_metro[g]),
        lambda s: min(s, key=lambda g: m_tjan[g]),
        lambda s: max(s, key=lambda g: m_slow[g]),
        lambda s: next(iter(s)),
    ]
    raw_to_new: dict[int, int] = {}
    for new_id, picker in enumerate(picks):
        chosen = picker(rem)
        rem.remove(chosen)
        raw_to_new[chosen] = new_id

    cluster_ids = np.array([raw_to_new[int(g)] for g in raw_labels], dtype=int)
    name_map = {cid: cname for cid, cname, _ in CLUSTER_SPECS}
    cluster_names = [name_map[int(cid)] for cid in cluster_ids]

    score_cols = [
        ("score_climate", ctx["s_clim"]), ("score_medical", ctx["s_med"]),
        ("score_transport", ctx["s_trans"]), ("score_cost", ctx["s_cost"]),
        ("score_livability", ctx["s_live"]), ("score_safety", ctx["s_safe"]),
    ]
    cluster_rows = []
    for cid, cname, color in CLUSTER_SPECS:
        idx = np.flatnonzero(cluster_ids == cid)
        z_sub = z_w[idx]
        d_cent = np.linalg.norm(z_sub - z_sub.mean(axis=0), axis=1)
        d_thresh = float(np.percentile(d_cent, 92.0)) if len(idx) > 10 else np.inf
        cand = [int(idx[k]) for k in range(len(idx)) if d_cent[k] <= d_thresh]
        cand_rules = {
            0: lambda i: elev[i] >= 2200.0,
            1: lambda i: tjan[i] >= 10.0,
            2: lambda i: tjan[i] >= 6.0 and tjul[i] <= 24.2,
            4: lambda i: tjan[i] <= -8.0 and tjul[i] <= 24.8,
            5: lambda i: types[i] != "市辖区" and (vil[i] >= 5.0 or ctx["scenic_4a_plus"][i] >= 2.0),
        }
        if cid in cand_rules:
            sub_cand = [i for i in cand if cand_rules[cid](i)]
            if len(sub_cand) >= 5:
                cand = sub_cand

        def _rep_rank(i: int) -> tuple[float, str]:
            ly = 0.0 if np.isnan(ctx["lying"][i]) else float(ctx["lying"][i])
            if cid == 5:
                lv = 0.0 if np.isnan(ctx["s_live"][i]) else float(ctx["s_live"][i])
                return (-(0.45 * ly + 0.55 * lv), ctx["codes"][i])
            return (-ly, ctx["codes"][i])

        cand.sort(key=_rep_rank)
        top_list, seen_cities, prov_cnt = [], set(), {}
        for i in cand:
            cg = f"M:{prov[i]}" if prov[i] in MUNI_PROVS else (ctx["city_codes"][i] or ctx["codes"][i])
            if cg in seen_cities or prov_cnt.get(prov[i], 0) >= 2:
                continue
            seen_cities.add(cg)
            prov_cnt[prov[i]] = prov_cnt.get(prov[i], 0) + 1
            top_list.append({"code": ctx["codes"][i], "name": ctx["names"][i], "province_name": ctx["prov_names"][i]})
            if len(top_list) == 5:
                break
        if len(top_list) < 5:
            for i in cand:
                if not any(x["code"] == ctx["codes"][i] for x in top_list):
                    top_list.append({"code": ctx["codes"][i], "name": ctx["names"][i], "province_name": ctx["prov_names"][i]})
                    if len(top_list) == 5:
                        break

        avg_scores = {
            k: round(float(np.nanmean(arr[idx])), 1) if not np.all(np.isnan(arr[idx])) else 0.0
            for k, arr in score_cols
        }
        summary = (
            f"1月均温 {tjan[idx].mean():.1f}°C · 7月均温 {tjul[idx].mean():.1f}°C · "
            f"平均海拔 {int(round(float(elev[idx].mean())))}m · "
            f"评估均价 {int(round(float(np.median(p_eff[idx]))))}元/㎡"
        )
        cluster_rows.append((
            cid, cname, color, int(len(idx)), summary,
            json.dumps(top_list, ensure_ascii=False, separators=(",", ":")),
            json.dumps(avg_scores, ensure_ascii=False, separators=(",", ":")),
        ))
    return cluster_ids, cluster_names, pca_xy[:, 0], pca_xy[:, 1], cluster_rows


def _build_similar_counties(conn: sqlite3.Connection, ctx: dict[str, Any]) -> list[tuple]:
    code_to_idx = {c: i for i, c in enumerate(ctx["codes"])}
    monthly: dict[str, list[float | None]] = {}
    for code, month, temp in conn.execute(
        "SELECT code, month, temp FROM climate_monthly WHERE temp IS NOT NULL AND month BETWEEN 1 AND 12"
    ):
        if code in code_to_idx:
            monthly.setdefault(code, [None] * 12)[int(month) - 1] = float(temp)

    sub_idx = np.array(
        [code_to_idx[c] for c in ctx["codes"] if c in monthly and all(v is not None for v in monthly[c])],
        dtype=int,
    )
    m = len(sub_idx)
    if m < 6:
        return []

    temps_12 = np.array([monthly[ctx["codes"][i]] for i in sub_idx], dtype=float)
    imp = ctx["impute"]
    prov = ctx["prov_codes"]
    precip_imp = np.maximum(0.0, imp(ctx["precip_annual"], prov))[sub_idx]
    hum_imp = imp(ctx["humidity_annual"], prov)[sub_idx]
    muggy_imp = np.maximum(0.0, imp(ctx["muggy_days"], prov))[sub_idx]
    elev_imp = np.maximum(0.0, imp(ctx["elev"], prov))[sub_idx]
    pm25_imp = imp(ctx["pm25_chap"], prov)[sub_idx]

    v_raw = np.column_stack([
        temps_12, np.log1p(precip_imp), hum_imp, np.log1p(muggy_imp), np.log1p(elev_imp), pm25_imp,
    ])
    v_std = StandardScaler().fit_transform(v_raw)
    sigma = np.cov(v_std, rowvar=False)
    omega = np.linalg.inv(0.35 * sigma + 0.65 * np.eye(v_std.shape[1]))
    chol = np.linalg.cholesky(omega)
    d_mat = cdist(v_std @ chol, v_std @ chol, metric="euclidean")
    exp_mat = np.exp(-d_mat / 6.0)
    sim_mat = np.round(100.0 * exp_mat, 1)

    city_groups = np.array([
        f"M:{prov[i]}" if prov[i] in MUNI_PROVS else (ctx["city_codes"][i] or ctx["codes"][i])
        for i in sub_idx
    ], dtype=object)
    same_city = city_groups[:, None] == city_groups[None, :]

    sub_codes = [ctx["codes"][i] for i in sub_idx]
    p_eff = ctx["p_eff"][sub_idx]
    price_obs = ctx["price_county"][sub_idx]
    is_imp = ctx["cost_is_imputed"][sub_idx]
    tiers = [ctx["cost_tier"][i] for i in sub_idx]
    s_med = np.nan_to_num(ctx["s_med"][sub_idx], nan=0.0)
    s_trans = np.nan_to_num(ctx["s_trans"][sub_idx], nan=0.0)
    tjan, tjul = temps_12[:, 0], temps_12[:, 6]

    out_rows: list[tuple] = []
    k_top = min(150, m - 1)
    for r_i in range(m):
        src_code = sub_codes[r_i]
        d_row = d_mat[r_i].copy()
        d_row[same_city[r_i]] = np.inf
        cand5 = sorted(np.argpartition(d_row, 5)[:5].tolist(), key=lambda j: (d_row[j], sub_codes[j]))
        for rank, r_j in enumerate(cand5, 1):
            sim = float(sim_mat[r_i, r_j])
            dt = max(abs(float(tjan[r_i] - tjan[r_j])), abs(float(tjul[r_i] - tjul[r_j])))
            dh = abs(float(elev_imp[r_i] - elev_imp[r_j]))
            elev_note = "海拔相近" if dh <= 300.0 else f"海拔差 {int(round(dh))}m"
            out_rows.append((src_code, "climate", rank, sub_codes[r_j], sim, f"气候相似度 {sim:.1f}% · 1月/7月均温差 ≤{dt:.1f}°C · {elev_note}"))

        if p_eff[r_i] < 5000.0:
            continue
        d_all = d_mat[r_i].copy()
        d_all[r_i] = np.inf
        nn150 = np.argpartition(d_all, k_top)[:k_top]
        mask_alt = (
            (~same_city[r_i, nn150])
            & (sim_mat[r_i, nn150] >= 68.0)
            & (p_eff[nn150] <= 0.72 * float(p_eff[r_i]))
            & (elev_imp[nn150] <= max(2400.0, float(elev_imp[r_i]) + 400.0))
            & (s_med[nn150] >= 35.0)
            & (s_trans[nn150] >= 35.0)
        )
        alt_cands = nn150[mask_alt]
        if len(alt_cands) == 0:
            continue
        utils = (
            0.50 * exp_mat[r_i, alt_cands]
            + 0.30 * (1.0 - p_eff[alt_cands] / p_eff[r_i])
            + 0.20 * (s_med[alt_cands] + s_trans[alt_cands]) / 200.0
        )
        order_alt = sorted(range(len(alt_cands)), key=lambda k: (-float(utils[k]), sub_codes[int(alt_cands[k])]))[:5]
        for rank, k in enumerate(order_alt, 1):
            r_j = int(alt_cands[k])
            sim = float(sim_mat[r_i, r_j])
            drop_pct = int(round(100.0 * (1.0 - float(p_eff[r_j] / p_eff[r_i]))))
            if is_imp[r_i] == 0 and is_imp[r_j] == 0:
                obs_drop = int(round(100.0 * (1.0 - float(price_obs[r_j] / price_obs[r_i]))))
                reason = f"气候相似 {sim:.1f}% · 实测二手房均价低 {obs_drop}%"
            elif tiers[r_j] != tiers[r_i]:
                reason = f"气候相似 {sim:.1f}% · 综合居住成本分档更低（{tiers[r_j]}）"
            else:
                reason = f"气候相似 {sim:.1f}% · 区域推算居住成本低约 {drop_pct}%（{tiers[r_j]}）"
            out_rows.append((src_code, "alt", rank, sub_codes[r_j], sim, reason))
    return out_rows


def _compute_pareto_and_badges(ctx: dict[str, Any]) -> tuple[np.ndarray, list[str]]:
    n = len(ctx["codes"])
    s_mat = np.column_stack([ctx["s_clim"], ctx["s_med"], ctx["s_trans"], ctx["s_cost"], ctx["s_live"], ctx["s_safe"]])
    valid_s = ~np.isnan(s_mat).any(axis=1)
    is_pareto = np.zeros(n, dtype=int)
    if valid_s.any():
        sv = s_mat[valid_s]
        is_pareto[valid_s] = (~np.any(np.all(sv[None, :, :] >= sv[:, None, :], axis=2) & np.any(sv[None, :, :] > sv[:, None, :], axis=2), axis=1)).astype(int)

    has_coord = ~np.isnan(ctx["lat"]) & ~np.isnan(ctx["lng"])
    d_hav = _haversine_matrix(np.where(has_coord, ctx["lat"], 0.0), np.where(has_coord, ctx["lng"], 0.0))
    nbr_mask = (has_coord[:, None] & has_coord[None, :]) & (d_hav >= 15.0) & (d_hav <= 180.0)

    tjan, tjul, elev = ctx["temp_jan"], ctx["temp_jul"], ctx["elev"]
    comf, muggy, damp = ctx["comfort_days"], ctx["muggy_days"], ctx["damp_cold_days"]
    pm25, hsr, hosp3a = ctx["pm25_chap"], ctx["hsr_km"], ctx["hosp3a_km"]
    price_obs, s_med, s_trans = ctx["price_county"], ctx["s_med"], ctx["s_trans"]
    vill, sc4a, gi, herit, types = ctx["traditional_villages"], ctx["scenic_4a_plus"], ctx["gi_products"], ctx["heritage_count"], ctx["types"]

    tags_json: list[str] = []
    for i in range(n):
        tags: list[str] = []
        nbrs = np.flatnonzero(nbr_mask[i])
        if len(nbrs) >= 5:
            nbr_jul = tjul[nbrs][~np.isnan(tjul[nbrs])]
            if len(nbr_jul) >= 5 and not np.isnan(tjul[i]) and not np.isnan(elev[i]):
                med_jul = float(np.median(nbr_jul))
                if med_jul >= 26.5 and tjul[i] <= med_jul - 2.3 and elev[i] < 2500.0:
                    tags.append("清凉孤岛")
            nbr_jan = tjan[nbrs][~np.isnan(tjan[nbrs])]
            if len(nbr_jan) >= 5 and not np.isnan(tjan[i]):
                if tjan[i] >= float(np.median(nbr_jan)) + 2.3 and tjan[i] >= 4.0:
                    tags.append("暖冬河谷")

        if not np.isnan(comf[i]) and not np.isnan(muggy[i]) and not np.isnan(damp[i]) and not np.isnan(elev[i]):
            if comf[i] >= 210.0 and muggy[i] <= 5.0 and damp[i] <= 18.0 and elev[i] < 2500.0:
                tags.append("四季如春")
        if not np.isnan(pm25[i]) and not np.isnan(elev[i]) and pm25[i] <= 18.0 and elev[i] < 2500.0:
            tags.append("深呼吸氧吧")
        if not np.isnan(hsr[i]) and not np.isnan(hosp3a[i]) and hsr[i] <= 15.0 and hosp3a[i] <= 15.0:
            tags.append("双铁三甲直达")
        if (not np.isnan(price_obs[i]) and price_obs[i] <= 4500.0
                and not np.isnan(s_med[i]) and s_med[i] >= 55.0
                and not np.isnan(s_trans[i]) and s_trans[i] >= 55.0):
            tags.append("低门槛安居")
        if vill[i] >= 15.0 or (vill[i] >= 1.0 and (types[i] != "市辖区" or vill[i] >= 3.0) and sc4a[i] >= 3.0 and (gi[i] + herit[i]) >= 4.0):
            tags.append("古村风物名城")
        tags_json.append(json.dumps(tags[:3], ensure_ascii=False, separators=(",", ":")))
    return is_pareto, tags_json


def run_mining(conn: sqlite3.Connection, ctx: dict[str, Any]) -> dict[str, Any]:
    """执行三大数据挖掘模块并写入 counties, mining_clusters, county_similar."""
    c_ids, c_names, pca_x, pca_y, cluster_rows = _cluster_prototypes(ctx)
    similar_rows = _build_similar_counties(conn, ctx)
    is_pareto, tags_json = _compute_pareto_and_badges(ctx)

    conn.executemany(
        "UPDATE counties SET cluster_id=?, cluster_name=?, pca_x=?, pca_y=?, is_pareto=?, insight_tags=? WHERE code=?",
        [(int(c_ids[i]), c_names[i], float(pca_x[i]), float(pca_y[i]), int(is_pareto[i]), tags_json[i], ctx["codes"][i]) for i in range(len(ctx["codes"]))],
    )
    conn.execute("DELETE FROM mining_clusters")
    conn.executemany(
        "INSERT INTO mining_clusters(cluster_id, cluster_name, color, county_count, summary, top_codes, avg_scores) VALUES(?,?,?,?,?,?,?)",
        cluster_rows,
    )
    conn.execute("DELETE FROM county_similar")
    conn.executemany(
        "INSERT INTO county_similar(code, kind, rank, target_code, similarity, reason) VALUES(?,?,?,?,?,?)",
        similar_rows,
    )
    return {
        "cluster_count": len(cluster_rows),
        "pareto_count": int(is_pareto.sum()),
        "similar_climate_rows": sum(1 for r in similar_rows if r[1] == "climate"),
        "similar_alt_rows": sum(1 for r in similar_rows if r[1] == "alt"),
        "clusters": [
            {"cluster_id": r[0], "cluster_name": r[1], "color": r[2], "county_count": r[3],
             "summary": r[4], "top_codes": json.loads(r[5]), "avg_scores": json.loads(r[6])}
            for r in cluster_rows
        ],
    }
