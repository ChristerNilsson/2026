from fractions import Fraction
from math import gcd, lcm, sqrt
from statistics import mean, pstdev
from threading import Condition, Thread
from time import perf_counter

from ortools.sat.python import cp_model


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
        self.changed = Condition()
        self.last_improvement = None
        self.finished = False
        self.timed_out = False

    def solve(self, solver, model):
        self.last_improvement = perf_counter()
        watchdog = Thread(target=self.stop_when_stalled, args=(solver,))
        watchdog.start()
        try:
            return solver.solve(model, self)
        finally:
            with self.changed:
                self.finished = True
                self.changed.notify()
            watchdog.join()

    def stop_when_stalled(self, solver):
        with self.changed:
            while not self.finished:
                remaining = self.last_improvement + 5 - perf_counter()
                if remaining <= 0:
                    self.timed_out = True
                    break
                self.changed.wait(remaining)
        if self.timed_out:
            solver.stop_search()

    def on_solution_callback(self):
        squared_sum = self.value(self.squared_gaps)
        if squared_sum >= self.best:
            return

        self.best = squared_sum
        with self.changed:
            self.last_improvement = perf_counter()
            self.changed.notify()
        variance_numerator = self.count * squared_sum - self.total_gap ** 2
        deviation = sqrt(variance_numerator) * self.gap_unit / self.count
        print(f"{self.wall_time:9.3f} s  Standard deviation improved: {deviation:.6g}", flush=True)


def fairpair(elo, R, timeout=60):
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
    progress = Progress()
    status = solver.solve(model, progress)

    print("\nElo gap status:", solver.status_name(status))
    print("First solution:", progress.first_time)
    if status not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
        print("Total time:", perf_counter() - started)
        return None

    selected = [key for key, variable in x.items() if solver.value(variable)]
    initial_gaps = [abs(elo[i] - elo[j]) for i, j, _ in selected]
    print(f"Average Elo gap: {mean(initial_gaps):.2f}", flush=True)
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
            deviation_progress = DeviationProgress(
                squared_gaps, initial_squared_sum, optimal_gap, len(selected), divisor / denominator
            )
            deviation_status = deviation_progress.solve(solver, model)
            if deviation_progress.timed_out:
                print("No standard deviation improvement for 5 seconds. Search stopped.")
            print("Standard deviation status:", solver.status_name(deviation_status))
            if deviation_status in (cp_model.FEASIBLE, cp_model.OPTIMAL):
                if solver.value(squared_gaps) < initial_squared_sum:
                    selected = [key for key, variable in x.items() if solver.value(variable)]

    print("Total time:", perf_counter() - started)
    rounds = [[] for _ in range(R)]
    for i, j, r in selected:
        rounds[r].append((i, j))
    match_gaps = [abs(elo[i] - elo[j]) for i, j, _ in selected]
    print("Average Elo gap:", mean(match_gaps))
    print("Standard deviation:", pstdev(match_gaps))

    return rounds


def print_pairing_matrix(elo, rounds):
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
    column_width = max(2, len(str(len(rounds))))
    print("\nLottningsmatris (Elo)")
    header = "".join(f"{index % 10:>{column_width}}" for index in range(1, len(players) + 1))
    colour_width = len(rounds)
    print(f"{'':<{width}} | {header}")
    for i in players:
        cells = ("-" if i == j else round_by_pair.get((i, j), "") for j in players)
        row = "".join(f"{cell:>{column_width}}" for cell in cells)
        sequence = "".join(colours[i])
        print(f"{labels[i]:<{width}} | {row} | {sequence:<{colour_width}} | {elo_gap_totals[i]}")

    if game_gaps:
        print(f"\nGenomsnittligt Elo-gap per match: {mean(game_gaps):.2f}")
        print(f"Standardavvikelse för Elo-gap per match: {pstdev(game_gaps):.2f}")


elo = list(range(1500, 3100, 50))

rounds = fairpair(elo, R=5)

if rounds is not None:
    for r, games in enumerate(rounds, 1):
        print(f"\nRound {r}")

        for i, j in games:
            print(
                f"{i+1:3d} - {j+1:3d}",
                elo[i], elo[j],
                abs(elo[i] - elo[j])
            )

    print_pairing_matrix(elo, rounds)
