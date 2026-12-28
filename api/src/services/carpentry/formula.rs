//! The little arithmetic recipes are written in: `max(2, ceil(W * 0.7 / 500) + 1)`.

use std::collections::BTreeMap;
use std::fmt;

use laravel::db;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

const MAX_LENGTH: usize = 200;
/// Parentheses inside parentheses; far more than any measurement needs.
const MAX_DEPTH: usize = 24;

/// A measurement or a count: a number, or arithmetic over the variables of a recipe.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema, db::Json)]
#[serde(try_from = "Source", into = "Source")]
#[schemars(with = "Source")]
pub enum Formula {
    Number(f64),
    Written { text: String, expression: Expression },
}

/// How a formula is written in JSON.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
#[schemars(rename = "Formula")]
pub enum Source {
    Number(f64),
    Text(String),
}

#[derive(Clone, Debug, PartialEq, thiserror::Error)]
pub enum FormulaError {
    #[error("a fórmula \"{0}\" é longa demais")]
    TooLong(String),
    #[error("não entendi a fórmula \"{formula}\" em \"{at}\"")]
    Unreadable { formula: String, at: String },
    #[error("\"{0}\" não existe nesta receita")]
    UnknownVariable(String),
    #[error("a fórmula \"{0}\" não dá um número")]
    NotANumber(String),
}

/// What the names in a formula stand for.
#[derive(Clone, Debug, Default)]
pub struct Scope(BTreeMap<String, f64>);

impl Scope {
    pub fn set(&mut self, name: impl Into<String>, value: f64) {
        self.0.insert(name.into(), value);
    }

    pub fn with(&self, name: &str, value: f64) -> Self {
        let mut scope = self.clone();
        scope.set(name, value);

        scope
    }
}

impl Formula {
    pub fn in_scope(&self, scope: &Scope) -> Result<f64, FormulaError> {
        let value = match self {
            Self::Number(value) => *value,
            Self::Written { expression, .. } => expression.value(scope)?,
        };
        if !value.is_finite() {
            return Err(FormulaError::NotANumber(self.to_string()));
        }

        Ok(value)
    }

    /// The value as a number of things, never less than none.
    pub fn count_in(&self, scope: &Scope) -> Result<usize, FormulaError> {
        // `as` saturates, and whoever repeats anything checks the total...
        #[expect(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        Ok(self.in_scope(scope)?.max(0.0).floor() as usize)
    }

    pub fn holds_in(&self, scope: &Scope) -> Result<bool, FormulaError> {
        Ok(self.in_scope(scope)? != 0.0)
    }
}

impl From<f64> for Formula {
    fn from(value: f64) -> Self {
        Self::Number(value)
    }
}

impl From<Formula> for Source {
    fn from(formula: Formula) -> Self {
        match formula {
            Formula::Number(value) => Self::Number(value),
            Formula::Written { text, .. } => Self::Text(text),
        }
    }
}

impl TryFrom<Source> for Formula {
    type Error = FormulaError;

    fn try_from(source: Source) -> Result<Self, FormulaError> {
        Ok(match source {
            Source::Number(value) => Self::Number(value),
            Source::Text(text) => Self::Written {
                expression: Parser::new(&text)?.parse()?,
                text,
            },
        })
    }
}

impl fmt::Display for Formula {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Number(value) => write!(formatter, "{value}"),
            Self::Written { text, .. } => formatter.write_str(text),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Expression {
    Number(f64),
    Variable(String),
    Negative(Box<Expression>),
    Operation(Operator, Box<Expression>, Box<Expression>),
    Call(Function, Vec<Expression>),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Operator {
    Add,
    Subtract,
    Multiply,
    Divide,
    Less,
    More,
    AtMost,
    AtLeast,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Function {
    Min,
    Max,
    Floor,
    Ceil,
    Round,
    Mod,
    /// The second value when the first isn't 0, the third otherwise.
    If,
}

impl Expression {
    fn value(&self, scope: &Scope) -> Result<f64, FormulaError> {
        Ok(match self {
            Self::Number(value) => *value,
            Self::Variable(name) => *scope
                .0
                .get(name)
                .ok_or_else(|| FormulaError::UnknownVariable(name.clone()))?,
            Self::Negative(inner) => -inner.value(scope)?,
            Self::Operation(operator, left, right) => operator.apply(left.value(scope)?, right.value(scope)?),
            Self::Call(function, arguments) => {
                let values = arguments
                    .iter()
                    .map(|argument| argument.value(scope))
                    .collect::<Result<Vec<_>, _>>()?;
                function.apply(&values)
            }
        })
    }
}

impl Operator {
    fn apply(self, left: f64, right: f64) -> f64 {
        match self {
            Self::Add => left + right,
            Self::Subtract => left - right,
            Self::Multiply => left * right,
            Self::Divide => left / right,
            Self::Less => f64::from(left < right),
            Self::More => f64::from(left > right),
            Self::AtMost => f64::from(left <= right),
            Self::AtLeast => f64::from(left >= right),
        }
    }
}

impl Function {
    fn named(name: &str) -> Option<Self> {
        Some(match name {
            "min" => Self::Min,
            "max" => Self::Max,
            "floor" => Self::Floor,
            "ceil" => Self::Ceil,
            "round" => Self::Round,
            "mod" => Self::Mod,
            "if" => Self::If,
            _ => return None,
        })
    }

    fn takes(self, arguments: usize) -> bool {
        match self {
            Self::Min | Self::Max => arguments > 0,
            Self::Mod => arguments == 2,
            Self::If => arguments == 3,
            Self::Floor | Self::Ceil | Self::Round => arguments == 1,
        }
    }

    /// Called only with as many values as it `takes`.
    fn apply(self, values: &[f64]) -> f64 {
        match self {
            Self::Min => values.iter().copied().fold(f64::INFINITY, f64::min),
            Self::Max => values.iter().copied().fold(f64::NEG_INFINITY, f64::max),
            Self::Floor => values[0].floor(),
            Self::Ceil => values[0].ceil(),
            Self::Round => values[0].round(),
            Self::Mod => values[0].rem_euclid(values[1]),
            Self::If if values[0] != 0.0 => values[1],
            Self::If => values[2],
        }
    }
}

/// Reads a formula from left to right, the usual precedence: comparisons, then sums, then products.
struct Parser<'a> {
    formula: &'a str,
    rest: &'a str,
    depth: usize,
}

impl<'a> Parser<'a> {
    fn new(formula: &'a str) -> Result<Self, FormulaError> {
        if formula.chars().count() > MAX_LENGTH {
            return Err(FormulaError::TooLong(formula.chars().take(40).collect()));
        }

        Ok(Self {
            formula,
            rest: formula.trim_start(),
            depth: 0,
        })
    }

    fn parse(mut self) -> Result<Expression, FormulaError> {
        let expression = self.comparison()?;
        if !self.rest.is_empty() {
            return Err(self.unreadable());
        }

        Ok(expression)
    }

    fn comparison(&mut self) -> Result<Expression, FormulaError> {
        self.depth += 1;
        if self.depth > MAX_DEPTH {
            return Err(self.unreadable());
        }

        let left = self.sum()?;
        let operator = [
            ("<=", Operator::AtMost),
            (">=", Operator::AtLeast),
            ("<", Operator::Less),
            (">", Operator::More),
        ]
        .into_iter()
        .find_map(|(symbol, operator)| self.take(symbol).then_some(operator));
        let expression = match operator {
            Some(operator) => Expression::Operation(operator, left.into(), self.sum()?.into()),
            None => left,
        };
        self.depth -= 1;

        Ok(expression)
    }

    fn sum(&mut self) -> Result<Expression, FormulaError> {
        let mut left = self.product()?;
        loop {
            let operator = if self.take("+") {
                Operator::Add
            } else if self.take("-") {
                Operator::Subtract
            } else {
                return Ok(left);
            };
            left = Expression::Operation(operator, left.into(), self.product()?.into());
        }
    }

    fn product(&mut self) -> Result<Expression, FormulaError> {
        let mut left = self.term()?;
        loop {
            let operator = if self.take("*") {
                Operator::Multiply
            } else if self.take("/") {
                Operator::Divide
            } else {
                return Ok(left);
            };
            left = Expression::Operation(operator, left.into(), self.term()?.into());
        }
    }

    fn term(&mut self) -> Result<Expression, FormulaError> {
        if self.take("-") {
            return Ok(Expression::Negative(self.operand()?.into()));
        }

        self.operand()
    }

    fn operand(&mut self) -> Result<Expression, FormulaError> {
        if self.take("(") {
            let inner = self.comparison()?;
            self.expect(")")?;

            return Ok(inner);
        }

        let number = self.take_while(|character| character.is_ascii_digit() || character == '.');
        if !number.is_empty() {
            return number.parse().map(Expression::Number).map_err(|_| self.unreadable());
        }

        let name = self.take_while(|character| character.is_ascii_alphanumeric() || character == '_');
        if name.is_empty() {
            return Err(self.unreadable());
        }
        if self.take("(") {
            return self.call(name);
        }

        Ok(Expression::Variable(name.to_owned()))
    }

    fn call(&mut self, name: &str) -> Result<Expression, FormulaError> {
        let function = Function::named(name).ok_or_else(|| self.unreadable())?;
        let mut arguments = vec![self.comparison()?];
        while self.take(",") {
            arguments.push(self.comparison()?);
        }
        self.expect(")")?;
        if !function.takes(arguments.len()) {
            return Err(self.unreadable());
        }

        Ok(Expression::Call(function, arguments))
    }

    fn take(&mut self, symbol: &str) -> bool {
        let Some(rest) = self.rest.strip_prefix(symbol) else {
            return false;
        };
        self.rest = rest.trim_start();

        true
    }

    fn expect(&mut self, symbol: &str) -> Result<(), FormulaError> {
        if self.take(symbol) {
            Ok(())
        } else {
            Err(self.unreadable())
        }
    }

    fn take_while(&mut self, accepts: impl Fn(char) -> bool) -> &'a str {
        let end = self
            .rest
            .find(|character| !accepts(character))
            .unwrap_or(self.rest.len());
        let (taken, rest) = self.rest.split_at(end);
        self.rest = rest.trim_start();

        taken
    }

    fn unreadable(&self) -> FormulaError {
        FormulaError::Unreadable {
            formula: self.formula.to_owned(),
            at: self.rest.to_owned(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn formula(text: &str) -> Result<Formula, FormulaError> {
        Source::Text(text.to_owned()).try_into()
    }

    fn value(text: &str) -> f64 {
        let mut scope = Scope::default();
        scope.set("W", 600.0);
        scope.set("t", 15.0);

        formula(text).unwrap().in_scope(&scope).unwrap()
    }

    #[test]
    fn arithmetic_follows_the_usual_order() {
        assert_eq!(value("W - 2 * t"), 570.0);
        assert_eq!(value("(W - t) / 2"), 292.5);
        assert_eq!(value("-t + 10 - 5"), -10.0);
        assert_eq!(value("max(2, ceil(W * 0.7 / 500) + 1)"), 2.0);
        assert_eq!(value("mod(7, 3) + round(2.5) + floor(1.9)"), 5.0);
        assert_eq!(value("if(W > 500, t, 0) + if(0, t, 1)"), 16.0);
        assert_eq!(value("(W > 500) * 10 + (t >= 18)"), 10.0);
    }

    #[test]
    fn what_cant_be_read_is_refused() {
        for text in [
            "", "W +", "2 W", "(W", "sqrt(4)", "min()", "mod(1)", "1e9", "1.2.3", "W ; t",
        ] {
            assert!(formula(text).is_err(), "{text}");
        }
        assert!(formula(&"(".repeat(60)).is_err());
        assert!(formula(&"1+".repeat(200)).is_err());
    }

    #[test]
    fn values_that_make_no_sense_are_refused() {
        let scope = Scope::default();

        assert_eq!(
            formula("altura").unwrap().in_scope(&scope),
            Err(FormulaError::UnknownVariable("altura".to_owned()))
        );
        assert!(matches!(
            formula("1 / 0").unwrap().in_scope(&scope),
            Err(FormulaError::NotANumber(_))
        ));
        assert_eq!(formula("2 - 5").unwrap().count_in(&scope), Ok(0));
    }

    #[test]
    fn formulas_keep_the_way_they_were_written() {
        let json = serde_json::json!(["W - 2 * t", 40.0]);
        let formulas: Vec<Formula> = serde_json::from_value(json.clone()).unwrap();

        assert_eq!(serde_json::to_value(formulas).unwrap(), json);
    }
}
