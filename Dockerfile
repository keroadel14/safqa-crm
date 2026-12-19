# build context: repository root
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY src/ src/
RUN dotnet publish src/Safqa.API/Safqa.API.csproj -c Release -o /app /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:8.0
# fonts so QuestPDF can render Arabic quotes
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-core libfontconfig1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app .
# non-root runtime; persistent folder for Data Protection keys (password-reset tokens) - mount a volume here
RUN mkdir -p /var/lib/safqa/keys && chown -R app:app /var/lib/safqa
ENV ASPNETCORE_URLS=http://+:8080 DataProtection__KeysPath=/var/lib/safqa/keys
USER app
EXPOSE 8080
ENTRYPOINT ["dotnet", "Safqa.API.dll"]
