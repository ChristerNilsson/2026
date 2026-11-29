from statistics import mean, pstdev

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


def fairpair(elo, R, timeout=5):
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

    # Give larger Elo gaps slightly more weight.
    model.minimize(sum(
        abs(elo[i] - elo[j]) ** 1.01 * v
        for (i, j, r), v in x.items()
    ))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = timeout
    solver.parameters.num_search_workers = 4

    progress = Progress()
    status = solver.solve(model, progress)

    print("\nStatus:", solver.status_name(status))
    print("First solution:", progress.first_time)
    print("Total time:", solver.wall_time)

    if status not in (cp_model.FEASIBLE,
                      cp_model.OPTIMAL):
        return None

    cost = solver.objective_value
    bound = solver.best_objective_bound

    print("Cost:", cost)
    print("Lower bound:", bound)
    print("Optimality gap:",
          100 * (cost - bound) / max(cost, 1),
          "%")

    rounds = [
        [
            (i, j)
            for i, j, k in x
            if k == r and solver.value(x[i, j, k])
        ]
        for r in range(R)
    ]

    total_gap = sum(abs(elo[i] - elo[j]) for games in rounds for i, j in games)
    print("Average Elo gap:", total_gap / (N * R / 2))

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
