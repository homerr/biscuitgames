FROM rust:1-slim-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY data ./data
COPY web ./web

RUN cargo build --release --locked

FROM debian:bookworm-slim
WORKDIR /app

COPY --from=builder /app/target/release/onmyhead /usr/local/bin/onmyhead

ENV BIND_ADDR=0.0.0.0:3000
EXPOSE 3000
USER 1000:1000

CMD ["onmyhead"]
