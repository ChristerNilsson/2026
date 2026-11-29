import { solvePairings } from "./solver.mjs";

self.onmessage = async ({ data: { elo, roundCount, timeout } }) => {
    try {
        const [cpSat, { default: blossom }] = await Promise.all([
            import("https://esm.sh/cpsat-js@1.5.1/portable"),
            import("https://cdn.jsdelivr.net/npm/edmonds-blossom-fixed@1.0.1/+esm"),
        ]);
        const solver = await cpSat.CpSolver.create({
            locateFile: () => "https://cdn.jsdelivr.net/npm/cpsat-js@1.5.1/build/portable/cpsat.wasm",
        });
        self.postMessage(solvePairings(cpSat, solver, blossom, elo, roundCount, timeout));
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
