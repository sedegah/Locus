"""Regression tests for the canonical analysis engine.

Run with::

    python -m unittest discover -s tests -v
"""

import unittest

import sympy as sp
from sympy import S

from math_engine.analyzer import get_math_analysis_data
from math_engine.model import CanonicalExpression
from math_engine.parser import parse_user_equation
from symbolic.solver import finite_real_roots

x = sp.symbols("x")

REQUIRED_INPUT = "y = 22x^3 - x^2 + 6x - 19"
REQUIRED_ROOT = 0.870918307429698


class RequiredFunctionTests(unittest.TestCase):
    """The exact function called out in the bug report."""

    @classmethod
    def setUpClass(cls):
        cls.model = CanonicalExpression.parse(REQUIRED_INPUT)
        cls.payload = cls.model.analysis_payload()

    def test_expression_is_the_parsed_input(self):
        expected = 22 * x**3 - x**2 + 6 * x - 19
        self.assertEqual(sp.simplify(self.model.expr - expected), 0)
        self.assertEqual(self.payload["expression"], REQUIRED_INPUT)
        self.assertIn("22 x^{3}", self.payload["original"])

    def test_first_derivative(self):
        expected = 66 * x**2 - 2 * x + 6
        self.assertEqual(sp.simplify(self.model.derivative - expected), 0)
        self.assertEqual(self.payload["derivative"], sp.latex(expected))

    def test_second_derivative(self):
        expected = 132 * x - 2
        self.assertEqual(sp.simplify(self.model.second_derivative - expected), 0)
        self.assertEqual(self.payload["second_derivative"], sp.latex(expected))

    def test_single_real_root_approximation(self):
        roots, root_set = self.model.real_roots
        self.assertIsNotNone(roots)
        self.assertEqual(len(roots), 1)
        self.assertAlmostEqual(float(sp.N(roots[0], 17)), REQUIRED_ROOT, places=12)
        self.assertEqual(self.payload["real_roots_approx"], [f"{REQUIRED_ROOT:.15g}"])
        self.assertIn("0.870918307429698", self.payload["real_roots_approx"][0])

    def test_no_real_critical_points(self):
        critical, _ = self.model.critical_points
        self.assertEqual(critical, [])
        self.assertEqual(self.payload["critical_points"], r"\emptyset")
        self.assertEqual(self.payload["critical_points_summary"], "No real critical points")
        self.assertEqual(self.payload["critical_point_details"], [])

    def test_inflection_point_is_one_over_66(self):
        inflection, _ = self.model.inflection_points
        self.assertEqual(inflection, [sp.Rational(1, 66)])
        self.assertEqual(self.payload["inflection_points"], sp.latex(sp.FiniteSet(sp.Rational(1, 66))))

    def test_concavity_intervals(self):
        intervals, _ = self.model.concavity_intervals()
        self.assertEqual(len(intervals), 2)
        down, up = intervals
        self.assertEqual(down["direction"], "down")
        self.assertEqual(down["interval"], r"\left(-\infty, \frac{1}{66}\right)")
        self.assertEqual(up["direction"], "up")
        self.assertEqual(up["interval"], r"\left(\frac{1}{66}, \infty\right)")
        self.assertIn(
            r"\text{concave down on } \left(-\infty, \frac{1}{66}\right)",
            self.payload["concavity"],
        )
        self.assertIn(
            r"\text{concave up on } \left(\frac{1}{66}, \infty\right)",
            self.payload["concavity"],
        )

    def test_indefinite_integral(self):
        expected = sp.Rational(11, 2) * x**4 - x**3 / 3 + 3 * x**2 - 19 * x
        self.assertEqual(sp.simplify(self.model.integral_expr - expected), 0)
        self.assertTrue(self.payload["integral_ok"])
        self.assertEqual(self.payload["integral"], sp.latex(expected))

    def test_domain_is_all_reals(self):
        self.assertIs(self.model.domain_set, S.Reals)
        self.assertEqual(self.payload["domain"], r"\mathbb{R}")
        self.assertEqual(self.payload["domain_summary"], "All real numbers")


class ParserConsistencyTests(unittest.TestCase):
    def test_canonical_model_uses_the_shared_parser(self):
        text = "y = x^3 - 3x^2 + x - 19"
        self.assertEqual(
            sp.simplify(CanonicalExpression.parse(text).expr - parse_user_equation(text)),
            0,
        )

    def test_function_notation_is_accepted(self):
        model = CanonicalExpression.parse("f(x) = 22x^3 - x^2 + 6x - 19")
        payload = model.analysis_payload()
        self.assertEqual(
            sp.simplify(model.expr - (22 * x**3 - x**2 + 6 * x - 19)), 0
        )
        self.assertEqual(payload["derivative"], "66 x^{2} - 2 x + 6")
        self.assertEqual(payload["real_roots_approx"], [f"{REQUIRED_ROOT:.15g}"])

    def test_empty_set_is_finite(self):
        roots, root_set = finite_real_roots(66 * x**2 - 2 * x + 6)
        self.assertEqual(roots, [])
        self.assertIs(root_set, S.EmptySet)

    def test_implicit_equation_rejected_for_analysis(self):
        result = get_math_analysis_data("x^2 + y^2 = 25")
        self.assertIn("error", result)
        self.assertIn("Implicit", result["error"])

    def test_unsupported_variable_rejected(self):
        result = get_math_analysis_data("sin(t)")
        self.assertIn("error", result)
        self.assertIn("Unsupported variable", result["error"])

    def test_invalid_expression_returns_error(self):
        result = get_math_analysis_data("sin(")
        self.assertIn("error", result)

    def test_blank_input_returns_error(self):
        result = get_math_analysis_data("   ")
        self.assertIn("error", result)

    def test_missing_input_returns_error_instead_of_demo_function(self):
        for missing in (None, "", "   "):
            with self.subTest(value=missing):
                result = get_math_analysis_data(missing)
                self.assertIn("error", result)
                self.assertNotIn("derivative", result)


class AdditionalFunctionTests(unittest.TestCase):
    def test_parabola(self):
        model = CanonicalExpression.parse("y = x^2")
        payload = model.analysis_payload()
        self.assertEqual(payload["derivative"], "2 x")
        self.assertEqual(payload["second_derivative"], "2")
        self.assertEqual(payload["real_roots_approx"], ["0"])
        self.assertEqual(payload["critical_points_approx"], ["0"])
        self.assertEqual(payload["inflection_points_summary"], "No real inflection points")
        self.assertIn(
            r"\text{concave up on } \left(-\infty, \infty\right)",
            payload["concavity"],
        )

    def test_reciprocal_domain_and_concavity(self):
        model = CanonicalExpression.parse("y = 1/x")
        payload = model.analysis_payload()
        self.assertNotEqual(payload["domain"], r"\mathbb{R}")
        self.assertEqual(payload["real_roots_summary"], "No real roots")
        self.assertEqual(payload["critical_points_summary"], "No real critical points")
        self.assertIn("concave down", payload["concavity"])
        self.assertIn("concave up", payload["concavity"])

    def test_exponential_gaussian(self):
        model = CanonicalExpression.parse("y = exp(-x^2)")
        payload = model.analysis_payload()
        self.assertEqual(payload["real_roots_summary"], "No real roots")
        self.assertEqual(len(payload["critical_points_approx"]), 1)
        self.assertEqual(payload["critical_points_approx"], ["0"])
        self.assertEqual(len(payload["inflection_points_approx"]), 2)
        self.assertIn("concave down", payload["concavity"])
        self.assertIn("concave up", payload["concavity"])

    def test_trig_infinite_sets_do_not_crash(self):
        model = CanonicalExpression.parse("y = sin(x)")
        payload = model.analysis_payload()
        self.assertEqual(payload["real_roots_summary"], "Infinitely many roots")
        self.assertEqual(payload["critical_points_summary"], "Infinitely many critical points")
        self.assertIn("Infinitely many", payload["inflection_points_summary"])
        self.assertIn("alternates", payload["concavity"])

    def test_changing_the_expression_changes_the_payload(self):
        first = get_math_analysis_data(REQUIRED_INPUT)
        second = get_math_analysis_data("y = x^3 - 3x^2 + x - 19")
        self.assertNotEqual(first["expression"], second["expression"])
        self.assertNotEqual(first["derivative"], second["derivative"])
        self.assertEqual(second["derivative"], "3 x^{2} - 6 x + 1")

    def test_analysis_echoes_exact_source_for_staleness_checks(self):
        payload = get_math_analysis_data("  y = x^4 - 2x  ")
        self.assertEqual(payload["expression"], "y = x^4 - 2x")


if __name__ == "__main__":
    unittest.main()
