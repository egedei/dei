# Asama 1: React uygulamasini derle
FROM node:20-alpine AS derle
WORKDIR /uygulama
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
# Backend adresi derleme aninda gomulur (docker-compose.prod.yml build arg'i)
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Asama 2: statik dosyalari hafif bir web sunucusundan yayinla
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=derle /uygulama/dist /usr/share/nginx/html
EXPOSE 80
