# syntax=docker/dockerfile:1

FROM rust:1.100-slim-trixie AS build
WORKDIR /app
ENV CARGO_INCREMENTAL=0

# Dependências primeiro, com um `src` vazio: esta camada só é refeita quando o Cargo.lock ou `crates/` mudam.
COPY Cargo.toml Cargo.lock build.rs ./
COPY crates ./crates
RUN mkdir -p src database/migrations database/schema \
    && echo 'fn main() {}' > src/main.rs \
    && touch src/lib.rs \
    && cargo build --release --locked \
    && rm -rf src

COPY src ./src
COPY database ./database
# O Cargo compara datas: sem o `touch`, ficaria com o binário vazio de cima.
RUN mkdir -p database/schema \
    && touch src/main.rs src/lib.rs \
    && cargo build --release --locked

FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --home-dir /app martellus

WORKDIR /app
COPY --from=build /app/target/release/api /usr/local/bin/martellus-api
COPY public ./public
# As telas dos e-mails são lidas do disco, não vão no binário.
COPY resources ./resources
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# Um volume novo herda este dono; sem isto, os uploads falhariam por falta de permissão.
RUN mkdir -p storage/app/private storage/app/public storage/logs && chown -R martellus storage

USER martellus
ENV APP_ENV=production APP_DEBUG=false APP_BASE_PATH=/app SERVER_HOST=0.0.0.0 SERVER_PORT=8000
EXPOSE 8000
ENTRYPOINT ["docker-entrypoint.sh"]
