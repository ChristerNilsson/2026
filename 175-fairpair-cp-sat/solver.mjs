function blossomPairings(blossom, elo, roundCount) {
    let edges = [];
    for (let a = 0; a < elo.length; a++) {
        for (let b = a + 1; b < elo.length; b++) {
            const cost = Math.abs(elo[a] - elo[b]) ** 1.01;
            // Blossom maximizes integer weights. CP-SAT uses the original costs.
            edges.push([a, b, -Math.round(cost * 1000)]);
        }
    }
    const rounds = [];
    for (let round = 0; round < roundCount; round++) {
        const mate = blossom(edges, true);
        if (mate.length !== elo.length || mate.some((opponent, player) => opponent < 0 || mate[opponent] !== player)) {
            return null;
        }
        rounds.push(mate.flatMap((opponent, player) => player < opponent ? [[player, opponent]] : []));
        edges = edges.filter(([a, b]) => mate[a] !== b);
    }
    return rounds;
}

export function solvePairings(api, solver, blossom, elo, roundCount, timeout) {
    const started = performance.now();
    const deadline = started + timeout * 1000;
    const pairing = blossomPairings(blossom, elo, roundCount);
    const blossomGaps = pairing?.flatMap(games => games.map(([a, b]) => Math.abs(elo[a] - elo[b]))) ?? [];
    const colourDeadline = started + timeout * 200;
    const seed = pairing && solveModel(api, solver, elo, roundCount, colourDeadline, { pairing, fixed: true });
    const hint = seed?.hasSolution ? seed : null;
    const full = solveModel(api, solver, elo, roundCount, deadline, {
        pairing: hint ? null : pairing,
        hint: hint?.rounds,
    });
    const seconds = (performance.now() - started) / 1000;
    if (hint && (!full.hasSolution || hint.cost < full.cost)) {
        return { ...hint, status: "FEASIBLE", bound: full.bound, seconds, blossomGaps };
    }
    return { ...full, seconds, blossomGaps };
}

function solveModel({ CpModel, CpSolverStatus, LinearExpr }, solver, elo, roundCount, deadline,
    { pairing, fixed = false, hint }) {
    const model = new CpModel();
    const sum = values => values.reduce(
        (total, variable) => total.plus(variable.toLinearExpr()), LinearExpr.fromConstant(0));
    const games = [];
    const whiteGames = elo.map(() => Array.from({ length: roundCount }, () => []));
    const blackGames = elo.map(() => Array.from({ length: roundCount }, () => []));
    const opponents = elo.map(() => elo.map(() => []));
    const suggested = pairing?.map(games => new Map(games.flatMap(([a, b]) => [[a, b], [b, a]])));
    const suggestedVariables = pairing?.map(games => new Map(games.map(([a]) => [a, []])));
    for (let white = 0; white < elo.length; white++) {
        for (let black = 0; black < elo.length; black++) {
            if (white === black) continue;
            const cost = Math.abs(elo[white] - elo[black]) ** 1.01;
            for (let round = 0; round < roundCount; round++) {
                const isSuggested = suggested?.[round].get(white) === black;
                if (fixed && !isSuggested) continue;
                const variable = model.newBoolVar(`x_${white}_${black}_${round}`);
                games.push({ white, black, round, variable, cost });
                whiteGames[white][round].push(variable);
                blackGames[black][round].push(variable);
                opponents[Math.min(white, black)][Math.max(white, black)].push(variable);
                if (!fixed && isSuggested) suggestedVariables[round].get(Math.min(white, black)).push(variable);
            }
        }
    }

    const colours = elo.map((_, player) => Array.from({ length: roundCount },
        (_, round) => model.newBoolVar(`w_${player}_${round}`)));
    for (const [player, white] of colours.entries()) {
        for (let round = 0; round < roundCount; round++) {
            const whiteCount = sum(whiteGames[player][round]);
            model.add(whiteCount.plus(sum(blackGames[player][round])).equals(1));
            model.add(white[round].equals(whiteCount));
        }
        for (const pair of opponents[player].slice(player + 1)) {
            if (pair.length) model.addLinearConstraint(sum(pair), 0, 1);
        }
        for (let k = 1; k <= roundCount; k++) {
            model.addLinearConstraint(sum(white.slice(0, k)).times(2), k - 2, k + 2);
        }
        for (let round = 0; round + 2 < roundCount; round++) {
            model.addLinearConstraint(sum(white.slice(round, round + 3)), 1, 2);
        }
        model.addLinearConstraint(sum(white), Math.floor(roundCount / 2), Math.ceil(roundCount / 2));
    }
    model.add(colours[0][0].equals(1));

    if (pairing && !fixed) {
        for (const candidates of suggestedVariables) {
            for (const orientations of candidates.values()) {
                const selected = model.newBoolVar("blossom_pair");
                model.add(selected.equals(sum(orientations)));
                model.addHint(selected, 1);
            }
        }
    }

    if (hint) {
        const hintedOpponents = hint.map(games => new Map(games));
        for (const { white, black, round, variable } of games) {
            model.addHint(variable, Number(hintedOpponents[round].get(white) === black));
        }
        for (const [player, white] of colours.entries()) {
            for (const [round, variable] of white.entries()) {
                model.addHint(variable, Number(hintedOpponents[round].has(player)));
            }
        }
    }

    // The JS expression API accepts integer coefficients. Keep the original
    // floating-point objective by supplying it in the native CP-SAT model.
    model.toProto().floatingPointObjective = {
        $typeName: "operations_research.sat.FloatObjectiveProto",
        vars: games.map(game => game.variable.index),
        coeffs: games.map(game => game.cost),
        offset: 0,
        maximize: false,
    };

    const remaining = (deadline - performance.now()) / 1000;
    if (remaining <= 0) return { status: "UNKNOWN", hasSolution: false, bound: null };
    const result = solver.solve(model, { maxTimeInSeconds: remaining });
    const hasSolution = result.status === CpSolverStatus.OPTIMAL || result.status === CpSolverStatus.FEASIBLE;
    const rounds = Array.from({ length: roundCount }, () => []);
    if (hasSolution) {
        for (const { white, black, round, variable } of games) {
            if (Number(result.value(variable)) === 1) rounds[round].push([white, black]);
        }
    }
    return {
        status: CpSolverStatus[result.status],
        hasSolution,
        cost: result.objectiveValue,
        bound: result.status === CpSolverStatus.UNKNOWN ? null : result.bestObjectiveBound,
        rounds,
    };
}
