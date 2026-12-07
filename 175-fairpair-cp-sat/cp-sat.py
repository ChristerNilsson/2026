import argparse
import json
from datetime import datetime
from fractions import Fraction
from io import StringIO
from math import gcd, lcm, sqrt
from pathlib import Path
from random import randint
from statistics import mean, pstdev
from time import perf_counter

from ortools.sat.python import cp_model

FILE = "2026-12-07 12-42 FairPair.json"
MAXTIME = 60 # seconds

class Progress(cp_model.CpSolverSolutionCallback):

    def __init__(self):
        super().__init__()
        self.count = 0
        self.first_time = None

    def on_solution_callback(self):
        self.count += 1

        t = self.wall_time
        cost = self.objective_value
        bound = self.best_objective_bound

        if self.first_time is None:
            self.first_time = t

        print(
            f"{self.count:4d} "
            f"{t:9.3f} s "
            f"Cost: {cost:9.2f} "
            f"Bound: {bound:9.2f}"
        )


class DeviationProgress(cp_model.CpSolverSolutionCallback):

    def __init__(self, squared_gaps, best, total_gap, count, gap_unit):
        super().__init__()
        self.squared_gaps = squared_gaps
        self.best = best
        self.total_gap = total_gap
        self.count = count
        self.gap_unit = gap_unit

    def on_solution_callback(self):
        squared_sum = self.value(self.squared_gaps)
        if squared_sum >= self.best:
            return

        self.best = squared_sum
        variance_numerator = self.count * squared_sum - self.total_gap ** 2
        deviation = sqrt(variance_numerator) * self.gap_unit / self.count
        print(f"{self.wall_time:9.3f} s  Standard deviation improved: {deviation:.6g}", flush=True)


class FairPairProgress(cp_model.CpSolverSolutionCallback):
    def __init__(self, source, tournament, elo):
        super().__init__()
        self.source = source
        self.matrix_file = source.with_name(f"{source.stem}-matriser.txt")
        self.tournament = tournament
        self.elo = [Fraction(str(rating)) for rating in elo]
        self.round_count = int(tournament["settings"]["ROUNDS"])
        self.number = 1
        self.first_time = None
        self.variables = None

        rounds = [
            list(zip(pairing["white"], pairing["black"], strict=True))
            for pairing in tournament["pairings"]
        ]
        games = [game for round_games in rounds for game in round_games]
        self.best, average, deviation = self.evaluate(games)
        header = (
            f"{source.name} | {len(games)} matcher | "
            f"Genomsnittligt Elo-gap {average:.6f} | Standardavvikelse {deviation:.6f}"
        )
        self.saved_header = f"Ursprunglig FairPair-lottning | {header}"
        print(self.saved_header, flush=True)
        with self.matrix_file.open("a", encoding="utf-8") as output:
            if output.tell() == 0:
                print(self.saved_header, file=output)
                print_pairing_matrix(self.elo, rounds, file=output)
                print(file=output)

    def evaluate(self, games):
        gaps = [abs(self.elo[white] - self.elo[black]) for white, black in games]
        total = sum(gaps)
        squared_sum = sum(gap ** 2 for gap in gaps)
        average = total / len(gaps)
        variance = squared_sum / len(gaps) - average ** 2
        return (average, variance), float(average), sqrt(variance)

    def on_solution_callback(self):
        if self.first_time is None:
            self.first_time = self.wall_time
        selected = [key for key, variable in self.variables.items() if self.value(variable)]
        score, average, deviation = self.evaluate((white, black) for white, black, _ in selected)
        if score >= self.best:
            return

        pairings = [{"white": [], "black": [], "results": ""} for _ in range(self.round_count)]
        for white, black, round_index in selected:
            pairing = pairings[round_index]
            pairing["white"].append(white)
            pairing["black"].append(black)
            pairing["results"] += "x"
        snapshot = {**self.tournament, "pairings": pairings, "currRound": 0}
        payload = json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n"
        timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
        while True:
            destination = self.source.with_name(f"{self.source.stem}-{self.number:03d}.json")
            try:
                with destination.open("x", encoding="utf-8") as output:
                    output.write(payload)
                break
            except FileExistsError:
                self.number += 1

        header = (
            f"{timestamp} | Genomsnittligt Elo-gap {average:.6f} | "
            f"Standardavvikelse {deviation:.6f} | {destination.name}"
        )
        rounds = [list(zip(pairing["white"], pairing["black"], strict=True)) for pairing in pairings]
        matrix = StringIO()
        print(header, file=matrix)
        print_pairing_matrix(self.elo, rounds, file=matrix)
        print(file=matrix)
        with self.matrix_file.open("a", encoding="utf-8") as output:
            output.write(matrix.getvalue())

        self.best = score
        self.saved_header = header
        self.number += 1
        print(header, flush=True)


def fairpair(elo, R, timeout=60, progress=None):
    N = len(elo)

    assert N % 2 == 0
    assert 1 <= R < N

    model = cp_model.CpModel()

    # i = white, j = black
    x = {
        (i, j, r): model.new_bool_var(f"x_{i}_{j}_{r}")
        for i in range(N)
        for j in range(N)
        if i != j
        for r in range(R)
    }

    # Colour: white = 1, black = 0
    w = {
        (i, r): model.new_bool_var(f"w_{i}_{r}")
        for i in range(N)
        for r in range(R)
    }

    for i in range(N):
        for r in range(R):

            white = sum(
                x[i, j, r]
                for j in range(N) if j != i
            )

            black = sum(
                x[j, i, r]
                for j in range(N) if j != i
            )

            # Exactly one game per round
            model.add(white + black == 1)

            # Connect colour to game
            model.add(w[i, r] == white)

    # No repeated opponents
    for i in range(N):
        for j in range(i + 1, N):
            model.add(sum(
                x[i, j, r] + x[j, i, r]
                for r in range(R)
            ) <= 1)

    for i in range(N):

        # Colour balance after each round
        for k in range(1, R + 1):
            balance = 2 * sum(
                w[i, r] for r in range(k)
            ) - k

            model.add(balance >= -2)
            model.add(balance <= 2)

        # No three consecutive equal colours
        for r in range(R - 2):
            s = sum(
                w[i, r + k] for k in range(3)
            )

            model.add(s >= 1)
            model.add(s <= 2)

        # Final colour balance
        whites = sum(w[i, r] for r in range(R))

        model.add(whites >= R // 2)
        model.add(whites <= (R + 1) // 2)

    # Break global colour symmetry
    model.add(w[0, 0] == 1)

    # Express Elo gaps as integers without changing their variance ordering.
    ratings = [Fraction(str(rating)) for rating in elo]
    denominator = lcm(*(rating.denominator for rating in ratings))
    scaled = [int((rating - ratings[0]) * denominator) for rating in ratings]
    divisor = gcd(*scaled) or 1
    gaps = {(i, j): abs(scaled[i] - scaled[j]) // divisor
            for i, j, r in x if r == 0}
    total_gap = sum(gaps[i, j] * v for (i, j, r), v in x.items())
    model.minimize(total_gap)

    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 4
    solver.parameters.max_time_in_seconds = timeout
    started = perf_counter()
    if progress is None:
        progress = Progress()
    else:
        progress.variables = x
    status = solver.solve(model, progress)

    print("\nElo gap status:", solver.status_name(status))
    print("First solution:", progress.first_time)
    if status not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
        print("Total time:", perf_counter() - started)
        return None

    selected = [key for key, variable in x.items() if solver.value(variable)]
    if not isinstance(progress, FairPairProgress):
        initial_gaps = [abs(elo[i] - elo[j]) for i, j, _ in selected]
        print(f"Average Elo gap: {float(mean(initial_gaps)):.2f}", flush=True)
        print(f"Standard deviation: {pstdev(initial_gaps):.2f}", flush=True)

    if status == cp_model.OPTIMAL:
        optimal_gap = solver.value(total_gap)
        model.add(total_gap == optimal_gap)
        # At a fixed total gap, minimizing squared gaps also minimizes variance.
        squared_gaps = sum(gaps[i, j] ** 2 * v for (i, j, r), v in x.items())
        model.minimize(squared_gaps)
        initial_squared_sum = solver.value(squared_gaps)
        for variable in (*x.values(), *w.values()):
            model.add_hint(variable, solver.value(variable))

        remaining = timeout - (perf_counter() - started)
        if remaining > 0:
            solver.parameters.max_time_in_seconds = remaining
            deviation_progress = (
                progress if isinstance(progress, FairPairProgress) else DeviationProgress(
                    squared_gaps, initial_squared_sum, optimal_gap, len(selected), divisor / denominator
                )
            )
            deviation_status = solver.solve(model, deviation_progress)
            print("Standard deviation status:", solver.status_name(deviation_status))
            if deviation_status in (cp_model.FEASIBLE, cp_model.OPTIMAL):
                if solver.value(squared_gaps) < initial_squared_sum:
                    selected = [key for key, variable in x.items() if solver.value(variable)]

    print("Total time:", perf_counter() - started)
    rounds = [[] for _ in range(R)]
    for i, j, r in selected:
        rounds[r].append((i, j))
    if not isinstance(progress, FairPairProgress):
        match_gaps = [abs(elo[i] - elo[j]) for i, j, _ in selected]
        print("Average Elo gap:", float(mean(match_gaps)))
        print("Standard deviation:", pstdev(match_gaps))

    return rounds


def print_pairing_matrix(elo, rounds, file=None):
    players = sorted(range(len(elo)), key=lambda i: (-elo[i], i))
    labels = {i: str(elo[i]) for i in players}
    round_by_pair = {}
    colours = [[] for _ in elo]
    elo_gap_totals = [0] * len(elo)
    game_gaps = []
    for number, games in enumerate(rounds, 1):
        for white, black in games:
            round_by_pair[white, black] = number
            round_by_pair[black, white] = number
            colours[white].append("W")
            colours[black].append("B")
            gap = abs(elo[white] - elo[black])
            game_gaps.append(gap)
            elo_gap_totals[white] += gap
            elo_gap_totals[black] += gap

    width = max(len(label) for label in labels.values())
    column_width = max(len(str(len(players))), len(str(len(rounds)))) + 1
    print("\nLottningsmatris (Elo)", file=file)
    header = "".join(f"{player + 1:>{column_width}}" for player in players)
    colour_width = len(rounds)
    print(f"{'':<{width}} | {header} | Färg  | Totalt Elo-gap", file=file)
    for i in players:
        cells = ("-" if i == j else round_by_pair.get((i, j), "") for j in players)
        row = "".join(f"{cell:>{column_width}}" for cell in cells)
        sequence = "".join(colours[i])
        print(f"{labels[i]:<{width}} | {row} | {sequence:<{colour_width}} | {elo_gap_totals[i]}", file=file)

    if game_gaps:
        print(f"\nGenomsnittligt Elo-gap per match: {float(mean(game_gaps)):.2f}", file=file)
        print(f"Standardavvikelse för Elo-gap per match: {pstdev(game_gaps):.2f}", file=file)


def export_tournaments():
    tournaments = []
    matrices = StringIO()
    for player_count in range(6, 33, 2):
        elo = [randint(1600, 2000) for _ in range(player_count)]
        print(f"\n{player_count} spelare, 5 ronder", flush=True)
        rounds = fairpair(elo, R=5, timeout=60)
        if rounds is None:
            raise SystemExit(f"Ingen lottning hittades för {player_count} spelare.")

        if tournaments:
            print(file=matrices)
        print(f"{player_count} spelare, 5 ronder", file=matrices)
        print_pairing_matrix(elo, rounds, file=matrices)
        tournaments.append({
            "player_count": player_count,
            "time_limit_seconds": 60,
            "players": [{"id": i, "elo": rating} for i, rating in enumerate(elo, 1)],
            "rounds": [
                {
                    "round": number,
                    "games": [{"white": white + 1, "black": black + 1} for white, black in games],
                }
                for number, games in enumerate(rounds, 1)
            ],
        })

    Path("lottningsmatriser.txt").write_text(matrices.getvalue(), encoding="utf-8")
    Path("lottningar.json").write_text(json.dumps(tournaments, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "json_file", nargs="?", type=Path,
        default=Path(__file__).with_name(FILE),
        help="FairPair-fil med spelare och befintlig lottning.",
    )
    parser.add_argument("--export", action="store_true", help="Exportera fem ronder för 6–32 spelare (jämna antal).")
    args = parser.parse_args()
    if args.export:
        export_tournaments()
        return

    tournament = json.loads(args.json_file.read_text(encoding="utf-8-sig"))
    elo = [Fraction(str(player["elo"])) for player in tournament["players"]]
    progress = FairPairProgress(args.json_file, tournament, elo)
    fairpair(elo, R=progress.round_count, timeout=MAXTIME, progress=progress)
    print(f"Bästa sparade lottning från körningen | {progress.saved_header}", flush=True)


if __name__ == "__main__":
    main()
